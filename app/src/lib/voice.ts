// The coach's voice. Recorded clips (the same voice as the test build) when the words match one exactly,
// otherwise the iPhone's own voice. A new line always cuts off the one before it.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Speech from 'expo-speech';

import { CLIPS } from './voice-clips';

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
  for (const part of parts) {
    if (mine !== token) return;
    if (CLIPS[part]) {
      const p = player(part);
      await p.seekTo(0);
      p.play();
      await wait(CLIPS[part].secs * 1000 + (opts.gap ?? 120));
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
