// Every line the coach says before an exercise. tools/voice_lines.mjs runs this same code over the whole library to list
// what must be recorded, so the words here and the recordings can't drift apart. After changing any wording here or in
// clips/manifest.json, run tools/build_voice.py: a line with no recording is spoken by the phone's own, different voice.
import type { LibraryExercise } from './library';
import type { PlanExercise } from './plan';

type Worded = Pick<LibraryExercise, 'name' | 'position' | 'setup' | 'steps' | 'script'>;
type Dose = Pick<PlanExercise, 'sets' | 'reps' | 'holdSeconds' | 'durationSeconds' | 'side'> & { notes?: string | null };

// The library is written for the operated side. When the plan names the side, say it: "the right knee". When it says both or
// each side, "operated" would contradict it. With no side in the plan, "operated" stays.
export function forSide<T extends Worded>(ex: T | undefined, side: string | null | undefined): T | undefined {
  if (!ex || !side) return ex;
  const word = side === 'left' || side === 'right' ? side : 'working';
  const Word = word[0].toUpperCase() + word.slice(1);
  const fix = (t: string) =>
    // "Right side up" would sound like "the right way up".
    (word === 'working' ? t : t.replace(/\bOperated side up\b/g, `${Word} side on top`))
      .replace(/\boperated\b/g, word)
      .replace(/\bOperated\b/g, Word);
  return { ...ex, setup: fix(ex.setup), steps: ex.steps.map(fix), script: fix(ex.script) };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const time = (s: number) => (s >= 60 && s % 60 === 0 ? plural(s / 60, 'minute') : plural(s, 'second'));

/** The dose as short sentences, each its own recording, so any mix of numbers stays in the coach's voice. */
export function doseLines(e: Dose): string[] {
  const out: string[] = [];
  if (e.durationSeconds) out.push(`${time(e.durationSeconds)}.`);
  if (e.reps && !(e.reps === 1 && e.holdSeconds)) out.push(`${plural(e.reps, 'rep')}.`);
  if (e.holdSeconds) out.push(`Hold for ${time(e.holdSeconds)}.`);
  if (!out.length) return ['How much to do is on your screen.'];
  if (e.sets && e.sets > 1 && e.reps) out.push(`${e.sets} sets.`);
  if (e.side === 'left') out.push('Left side.');
  if (e.side === 'right') out.push('Right side.');
  if (e.side === 'each') out.push('Each side.');
  if (e.side === 'both') out.push('Both sides.');
  return out;
}

/** An on-screen dose ("3 × 10, hold 5 s") in words, for VoiceOver, which would say "3 times 10, hold 5 S". */
export const doseAloud = (label: string) =>
  label
    .replace(/(\d+) × (\d+)/g, '$1 sets of $2')
    .replace(/\b1 s\b/g, '1 second')
    .replace(/(\d) s\b/g, '$1 seconds')
    .replace(/\b1× a day/g, 'once a day')
    .replace(/\b2× a day/g, 'twice a day')
    .replace(/(\d)× a day/g, '$1 times a day');

/** prevName: the exercise just finished; null when there was none, '' when it was one only the sheet names. */
export function prepLines(e: Dose, ex: Worded | undefined, prevName: string | null): string[] {
  return [
    prevName ? `${prevName} done. Well done. Next:` : prevName === '' ? 'Nicely done.' : null,
    // A name typed from the sheet can't be recorded ahead of time.
    ex ? `${ex.name}.` : 'This one is from your sheet. Its name is on your screen.',
    ex ? `${ex.position}.` : null,
    ex?.setup,
    ex
      ? ex.steps.join(' ')
      : e.notes
        ? "Your sheet's instructions are on your screen."
        : "Your sheet doesn't describe this one. Do it the way your P T showed you, or skip it.",
    ...doseLines(e),
    "Tap I'm ready when you are set.",
  ].filter((l): l is string => !!l);
}
