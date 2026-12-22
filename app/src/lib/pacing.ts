// Turns one exercise into a timeline the session plays by itself, as in the test build.
// Pace only changes the time the sheet doesn't prescribe (moving, relaxing, resting). A prescribed hold is never changed.
import type { PlanExercise } from './plan';

export type Pace = 'slow' | 'normal' | 'fast';
export const PACE: Record<Pace, { move: number; relax: number; rest: number }> = {
  slow: { move: 4, relax: 5, rest: 15 },
  normal: { move: 3, relax: 3, rest: 10 },
  fast: { move: 2, relax: 2, rest: 5 },
};
export const READY = 5;

/** What the voice says for each half of a rep, for exercises that have recorded cues. */
export const VO: Record<string, [string, string]> = {
  'p-quad': ['Tighten', 'Relax'],
  'p-heel': ['Bend', 'Slide back'],
  'p-ankle': ['Point down', 'Pull up'],
  'p-slr': ['Lift', 'Lower'],
  'p-saq': ['Straighten', 'Lower'],
  'p-bend': ['Bend', 'Release'],
};
/** These move into position, hold, then come back: the move, hold and return are timed separately. */
export const LIFT = new Set(['p-slr', 'p-saq', 'p-bend']);

export type Seg = {
  kind: 'ready' | 'act' | 'hold' | 'ret' | 'rest' | 'switch' | 'timed' | 'free';
  dur: number; // seconds; 0 for 'free' (the patient taps Done)
  rep: number;
  reps: number;
  set: number;
  sets: number;
  side: 1 | 2 | null;
};

export function segsOf(e: PlanExercise, pace: Pace): Seg[] {
  const P = PACE[pace];
  const sides = e.side === 'each' ? 2 : 1;
  const sets = Math.max(1, e.sets ?? 1);
  const hold = e.holdSeconds ?? 0;
  const reps = e.reps ?? (hold ? 1 : 0);
  const base = { rep: 0, reps, set: 1, sets, side: sides > 1 ? (1 as const) : null };
  if (e.durationSeconds) return [{ ...base, kind: 'ready', dur: READY }, { ...base, kind: 'timed', dur: e.durationSeconds }];
  // No numbers we can pace (e.g. "as tolerated"): show the sheet's words and let the patient say when they're done.
  if (!reps) return [{ ...base, kind: 'free', dur: 0 }];
  const lift = hold > 0 && !!e.libraryId && LIFT.has(e.libraryId);
  const out: Seg[] = [{ ...base, kind: 'ready', dur: READY }];
  for (let sd = 1; sd <= sides; sd++) {
    const side = sides > 1 ? (sd as 1 | 2) : null;
    if (sd > 1) out.push({ ...base, side, kind: 'switch', dur: 8 });
    for (let s = 1; s <= sets; s++) {
      for (let n = 1; n <= reps; n++) {
        const at = { rep: n, reps, set: s, sets, side };
        out.push({ ...at, kind: 'act', dur: lift ? P.move : hold || P.move });
        if (lift) out.push({ ...at, kind: 'hold', dur: hold });
        out.push({ ...at, kind: 'ret', dur: hold && !lift ? P.relax : P.move });
      }
      if (s < sets) out.push({ ...base, set: s + 1, side, kind: 'rest', dur: P.rest });
    }
  }
  return out;
}

/** What the voice says when a segment starts. Counting during holds and the get-ready countdown happens per second. */
export function cueFor(seg: Seg, libraryId: string | null, hasHold: boolean): string[] {
  const vo = libraryId ? VO[libraryId] : undefined;
  const last = seg.rep === seg.reps && seg.set === seg.sets && seg.reps > 1 ? 'Last one.' : null;
  switch (seg.kind) {
    case 'act':
      if (hasHold) return [last, vo?.[0] ?? 'Hold'].filter(Boolean) as string[];
      return [last, vo?.[0], String(seg.rep)].filter(Boolean) as string[];
    case 'hold':
      return ['Hold'];
    case 'ret':
      return hasHold ? [vo?.[1] ?? 'Relax'] : vo ? [vo[1]] : [];
    case 'rest':
      return ['Rest'];
    case 'switch':
      return ['That side is done. Now the other side.'];
    default:
      return [];
  }
}

/** Seconds a segment counts aloud each second: the get-ready countdown and holds up to 15 s (the recorded numbers). */
export function countsAloud(seg: Seg, hasLift: boolean) {
  if (seg.kind === 'ready') return 'down';
  if (seg.kind === 'hold' || (seg.kind === 'act' && !hasLift && seg.dur > 3 && seg.dur <= 15)) return 'up';
  return null;
}

export const ENCOURAGE = ["You're doing great.", 'Nicely done.', 'Good, steady work.', 'Well done. Keep it smooth.', "That's the way.", 'Looking good.'];

export function sessionMinutes(segs: Seg[][]) {
  return Math.max(1, Math.round(segs.flat().reduce((n, s) => n + s.dur, 0) / 60 + segs.length * 0.5));
}
