// The coach's voice. Recorded clips (the same voice as the test build) when the words match one,
// otherwise the iPhone's own voice. One block of lines never mixes the two voices (Rick, 22 Dec): if any line
// in it has no clip, the whole block uses the iPhone's voice. A new line always cuts off the one before it.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Speech from 'expo-speech';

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
  await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers' }).catch(() => {});
}

function player(key: string) {
  let p = players.get(key);
  if (!p) {
    p = createAudioPlayer(CLIPS[key].file);
    players.set(key, p);
  }
  return p;
}

export function hush() {
  token++;
  for (const p of players.values()) p.pause();
  Speech.stop();
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
      await p.seekTo(0);
      p.play();
      await wait(CLIPS[key].secs * 1000 + (opts.gap ?? 120));
    } else {
      await new Promise<void>((done) =>
        Speech.speak(part, { language: 'en-GB', rate: 0.95, onDone: () => done(), onStopped: () => done(), onError: () => done() }),
      );
    }
  }
}

/** Load the clips used every session, so the first count isn't late. */
export function warmUp() {
  init();
  for (const k of ['1', '2', '3', '4', '5', 'Rest', 'Hold', 'Relax', 'Last one.']) player(k);
}
