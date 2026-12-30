// Prints, as JSON, every line the app can say for the whole library. Used by build_voice.py. Needs Node 22.18 or newer.
import { readFileSync } from 'node:fs';
import { ENCOURAGE, VO, cueFor } from '../app/src/lib/pacing.ts';
import { doseLines, forSide, prepLines } from '../app/src/lib/spoken.ts';

const lib = JSON.parse(readFileSync(new URL('../clips/manifest.json', import.meta.url), 'utf8')).exercises;
const lines = new Set();
const add = (l) => l.forEach((x) => lines.add(x));
const none = { sets: null, reps: null, holdSeconds: null, durationSeconds: null, side: null };

for (const ex of lib) for (const side of [null, 'left', 'right', 'both', 'each']) add(prepLines({ ...none, side }, forSide(ex, side), ex.name));
add(prepLines(none, undefined, ''));
add(prepLines({ ...none, notes: 'From the sheet' }, undefined, ''));

const upTo = (n, ...more) => [...Array.from({ length: n }, (_, i) => i + 1), ...more];
for (const reps of upTo(30, 35, 40, 45, 50, 60, 100)) add(doseLines({ ...none, reps }));
for (const holdSeconds of upTo(30, 35, 40, 45, 50, 60, 90, 120, 180, 240, 300, 600)) add(doseLines({ ...none, holdSeconds }));
for (const s of [5, 10, 15, 20, 30, 45, 60, 90, ...upTo(20, 25, 30, 45, 60).map((m) => m * 60)]) add(doseLines({ ...none, durationSeconds: s }));
for (const sets of upTo(10)) for (const side of ['left', 'right', 'both', 'each']) add(doseLines({ ...none, reps: 10, sets, side }));

// During the session: counting reps and holds, cues, and the words between and after exercises.
add(upTo(60).map(String));
for (const id of [null, ...Object.keys(VO)])
  for (const kind of ['act', 'hold', 'ret', 'rest', 'switch'])
    for (const hold of [true, false]) for (const rep of [1, 2]) add(cueFor({ kind, dur: 5, rep, reps: 2, set: 1, sets: 1, side: null }, id, hold));
for (const rep of upTo(30)) add(cueFor({ kind: 'ret', dur: 3, rep, reps: 99, set: 1, sets: 1, side: null }, null, true));
add(ENCOURAGE);
add(['That was the last one. Well done.', "That's the end of the session.", 'Every exercise done. Well done.', 'Well done for what you did today.']);

console.log(JSON.stringify([...lines]));
