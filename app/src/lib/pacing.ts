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
  laq: ['Straighten', 'Lower'],
  tke: ['Straighten', 'Relax'],
  hcurl: ['Bend', 'Lower'],
  prone: ['Bend', 'Lower'],
  squat: ['Bend', 'Straighten'],
  elbow: ['Bend', 'Straighten'],
  bridge: ['Lift', 'Lower'],
  abd: ['Lift', 'Lower'],
  smarch: ['Lift', 'Lower'],
  march: ['Lift', 'Lower'],
  clam: ['Lift', 'Lower'],
  slabd: ['Lift', 'Lower'],
  heelr: ['Lift', 'Lower'],
  sheel: ['Lift', 'Lower'],
  cane: ['Lift', 'Lower'],
  wand: ['Lift', 'Lower'],
};
/** On screen only, for moves that don't go out and come back: the voice says just the rep number for these. */
export const WORDS: Record<string, [string, string]> = {
  ankle: ['Circle', 'Keep circling'],
  rolls: ['Lift', 'Roll back'],
};
/**
 * These move into position, hold, then come back: the move, hold and return are timed separately, so the hold's count
 * starts when the demo is in position. In the others the hold is the whole exercise (a quad set, pressing into a wall).
 */
export const LIFT = new Set([
  ...Object.keys(VO).filter((id) => id !== 'p-quad'),
  ...['hams', 'step', 'sts', 'habd', 'hext', 'press', 'strap', 'slide', 'pulley', 'wwalk', 'er', 'bir', 'cer', 'sler', 'rows', 'towel', 'shift', 'ltr'],
]);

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

/** After a held rep: "That's 3.", or "One more." when one is left. The last rep is followed by its own line. */
function repDone(seg: Seg) {
  const togo = seg.reps - seg.rep;
  if (togo < 1) return null;
  return togo === 1 ? 'One more.' : seg.rep <= 30 ? `That's ${seg.rep}.` : null;
}

/** What the voice says when a segment starts. Counting during holds and the get-ready countdown happens per second. */
export function cueFor(seg: Seg, libraryId: string | null, hasHold: boolean): string[] {
  const vo = libraryId ? VO[libraryId] : undefined;
  const lift = !!libraryId && LIFT.has(libraryId);
  const last = seg.rep === seg.reps && seg.set === seg.sets && seg.reps > 1 ? 'Last one.' : null;
  switch (seg.kind) {
    case 'ready':
      return [String(seg.dur)];
    case 'act':
      // No word for the move: say the rep number, and "Hold" comes when the demo is in position.
      if (hasHold) return [vo?.[0] ?? (lift ? (last ?? String(seg.rep)) : 'Hold')];
      // "Last one." takes the number's place: there isn't time for both.
      return [last, vo?.[0], last ? null : String(seg.rep)].filter(Boolean) as string[];
    case 'hold':
      return ['Hold'];
    case 'ret':
      // The hold's countdown leaves no room for the rep number, so it's said on the way back.
      if (hasHold) return [vo?.[1] ?? 'Relax', lift && !vo ? null : repDone(seg)].filter(Boolean) as string[];
      return vo ? [vo[1]] : [];
    case 'rest':
      return ['Rest'];
    case 'switch':
      return ['That side is done. Now the other side.'];
    default:
      return [];
  }
}

/** Whether to say how many seconds are left, the same number as on screen: the get-ready countdown and holds. */
export function countsAloud(seg: Seg, hasHold: boolean, hasLift: boolean, left: number) {
  const counting = seg.kind === 'ready' || seg.kind === 'hold' || (seg.kind === 'act' && hasHold && !hasLift);
  // Long holds: every ten seconds, then the last fifteen.
  return counting && (left <= 15 || (left % 10 === 0 && left <= 60));
}

export const ENCOURAGE = ["You're doing great.", 'Nicely done.', 'Good, steady work.', 'Well done. Keep it smooth.', "That's the way.", 'Looking good.'];

export function sessionMinutes(segs: Seg[][]) {
  return Math.max(1, Math.round(segs.flat().reduce((n, s) => n + s.dur, 0) / 60 + segs.length * 0.5));
}
