// The coach's voice. Recorded clips (the same voice as the test build) when the words match one, otherwise a woman's
// voice from the iPhone. spoken.ts holds the wording; tools/build_voice.py records it.
// One block of lines never mixes the two voices (Rick, 22 Dec): if any line in it has no clip, the whole block uses the
// iPhone's voice. A new line always cuts off the one before it.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Speech from 'expo-speech';

import { ANDROID } from '@/theme';

import { CLIPS } from './voice-clips';

// Lenient match, so small wording changes don't lose the recording: case, punctuation, and "operated"/"working" are ignored.
const norm = (t: string) =>
  t
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/\b(operated|working) /g, '')
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const BY_NORM = new Map(Object.keys(CLIPS).map((k) => [norm(k), k]));
const clipKey = (t: string) => (CLIPS[t] ? t : BY_NORM.get(norm(t)));

let ready = false;
let token = 0;
const players = new Map<string, AudioPlayer>();
let enabled = true;

export function setVoiceOn(on: boolean) {
  enabled = on;
  if (!on) hush();
}

async function init() {
  if (ready) return;
  ready = true;
  // Plays with the ringer switch on silent, and lowers music or podcasts instead of stopping them.
  // Keeps talking when the phone locks (Rick, 22 Dec). Without shouldPlayInBackground, the line being said is cut off.
  await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', shouldPlayInBackground: true }).catch(() => {});
}

// Clips stay loaded so they start on time, oldest out first: a session uses more of them than a phone should hold open.
// Every Android player holds a decoder and a media session, which phones limit and which are slow to make. So Android
// keeps fewer, and gives the oldest one its next clip instead of making a new one.
const MAX_LOADED = ANDROID ? 12 : 40;

function player(key: string) {
  let p = players.get(key);
  if (!p && ANDROID && players.size >= MAX_LOADED) {
    const [oldest, old] = players.entries().next().value!;
    players.delete(oldest);
    old.pause();
    old.replace(CLIPS[key].file);
    p = old;
  }
  // By default expo-audio ends the audio session 100 ms after every clip. That cut the iPhone's voice off half a second
  // into whatever came next, and made music jump up and down between counts. release() ends it with the session.
  if (!p) p = createAudioPlayer(CLIPS[key].file, { keepAudioSessionActive: true, ...(ANDROID && { updateInterval: 60_000 }) }); // nothing here listens for updates
  players.delete(key);
  players.set(key, p);
  if (players.size > MAX_LOADED) {
    const [oldest, old] = players.entries().next().value!;
    players.delete(oldest);
    old.remove();
  }
  return p;
}

// On Android each call to a player waits for the main thread, so there only the one that is talking is stopped.
let talking: AudioPlayer | null = null;

export function hush() {
  token++;
  if (ANDROID) talking?.pause();
  else for (const p of players.values()) p.pause();
  talking = null;
  Speech.stop();
}

/** Leaving the session: stop talking, free the clips, and let music come back to full volume. */
export function release() {
  hush();
  toLoad = [];
  for (const p of players.values()) p.remove();
  players.clear();
}

// Making a player holds up the screen on Android, so clips load one at a time there, with a gap for the screen to draw.
let toLoad: string[] = [];
let loading = false;
async function load(keys: string[]) {
  if (!ANDROID) {
    for (const k of keys) player(k);
    return;
  }
  toLoad.push(...keys);
  if (loading) return;
  loading = true;
  while (toLoad.length) {
    await wait(50);
    const key = toLoad.shift();
    if (key && !players.has(key)) player(key);
  }
  loading = false;
}

/** Loads lines about to be said, so the first word isn't lost. */
export function preload(lines: string[]) {
  if (!enabled) return;
  init();
  load(lines.map(clipKey).filter((k) => k != null));
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Left alone, iOS reads British English in a man's voice; the coach is a woman. Closest first.
const WOMEN = ['Kate', 'Serena', 'Stephanie', 'Martha', 'Karen', 'Moira', 'Tessa', 'Samantha'];
// Google's British women's voices, the ones on the phone first. Android gives codes, not names.
const ANDROID_WOMEN = ['en-gb-x-gbc-local', 'en-gb-x-gba-local', 'en-gb-x-gbg-local', 'en-gb-x-gbc-network', 'en-gb-x-gba-network'];
let phoneVoice: Promise<string | undefined> | null = null;
function findPhoneVoice() {
  phoneVoice ??= Speech.getAvailableVoicesAsync()
    .then((all) => {
      if (ANDROID) return ANDROID_WOMEN.find((id) => all.some((x) => x.identifier === id));
      for (const name of WOMEN) {
        const v = all.find((x) => x.language.startsWith('en') && x.name.split(' ')[0] === name);
        if (v) return v.identifier;
      }
    })
    .catch(() => undefined);
  return phoneVoice;
}

/** Says one line or several in a row. Resolves when finished or cut off. */
export async function say(what: string | (string | false | null | undefined)[], opts: { gap?: number } = {}) {
  if (!enabled) return;
  await init();
  const parts = (Array.isArray(what) ? what : [what]).filter((p): p is string => !!p);
  hush();
  const mine = token;
  const keys = parts.map(clipKey);
  const recorded = keys.every(Boolean);
  for (const [n, part] of parts.entries()) {
    if (mine !== token) return;
    const key = recorded ? keys[n] : undefined;
    if (key) {
      const p = player(key);
      // Android says a clip that has played to its end isn't loaded until it's rewound, so waiting first lost every second
      // use of it. Paused before that, because rewinding a finished clip there also starts it.
      if (ANDROID) {
        p.pause();
        await p.seekTo(0);
      }
      // A clip still loading would start late and talk over the next one.
      for (let ms = 0; !p.isLoaded && ms < 1000; ms += 20) await wait(20);
      if (!ANDROID) await p.seekTo(0);
      if (mine !== token) return;
      p.play();
      talking = p;
      await wait(CLIPS[key].secs * 1000 + (opts.gap ?? 120));
    } else {
      const voice = await findPhoneVoice();
      if (mine !== token) return;
      await new Promise<void>((done) =>
        Speech.speak(part, { language: 'en-GB', voice, rate: 0.95, onDone: () => done(), onStopped: () => done(), onError: () => done() }),
      );
    }
  }
}

/** Load the clips used every session, so the first count isn't late. */
export function warmUp() {
  init();
  load(['1', '2', '3', '4', '5', 'Rest', 'Hold', 'Relax', 'Last one.']);
}
