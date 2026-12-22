// The patient's plan, built from what the server read off the sheet. Pure functions, no storage.
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export type Side = 'left' | 'right' | 'both' | 'each';

/** Same shape as server/src/sheet.ts SheetExercise. */
export type SheetExercise = {
  sheetName: string;
  libraryId: string | null;
  side: Side | null;
  reps: number | null;
  sets: number | null;
  holdSeconds: number | null;
  durationSeconds: number | null;
  timesPerDay: number | null;
  days: Weekday[] | null;
  everyOtherDay: boolean;
  doseAsWritten: string;
  status: 'unchanged' | 'new' | 'changed' | 'removed';
  notes: string | null;
};

export type SheetQuestion = { exerciseIndex: number | null; question: string; options: string[] };

export type SheetResult = {
  kind: 'plan' | 'not_a_plan' | 'unreadable';
  reason: string | null;
  patientName: string | null;
  clinicName: string | null;
  therapistName: string | null;
  page: number | null;
  totalPages: number | null;
  exercises: SheetExercise[];
  questions: SheetQuestion[];
  safetyNotes: string[];
  otherNotes: string[];
};

export type PlanExercise = Omit<SheetExercise, 'status'> & { key: string };

export type Plan = {
  exercises: PlanExercise[];
  clinicName: string | null;
  therapistName: string | null;
  safetyNotes: string[];
  otherNotes: string[];
  savedAt: string;
};

export const keyOf = (e: { libraryId: string | null; sheetName: string }) =>
  e.libraryId ?? 'sheet:' + e.sheetName.trim().toLowerCase();

const SIDES: Record<string, Side> = {
  left: 'left',
  right: 'right',
  both: 'both',
  'both sides': 'both',
  'each side': 'each',
  each: 'each',
};

/** "How long should you hold?" + "10 seconds" sets the hold. Returns false when the answer isn't a single number for a known field. */
function applyNumber(ex: SheetExercise, question: string, answer: string): boolean {
  const m = answer.match(/^\s*(\d+(?:\.\d+)?)\s*(s|sec|secs|seconds?|min|mins|minutes?|reps?|sets?|times?(?: a day)?|x)?\s*$/i);
  if (!m) return false;
  const n = Number(m[1]);
  const unit = (m[2] ?? '').toLowerCase();
  const q = question.toLowerCase();
  if (/min/.test(unit) || (/minute/.test(q) && !unit)) return ((ex.durationSeconds = n * 60), true);
  if (/set/.test(unit) || (!unit && /\bsets?\b/.test(q))) return ((ex.sets = n), true);
  if (/^s$|sec/.test(unit) || /hold|second/.test(q)) return ((ex.holdSeconds = n), true);
  if (/time/.test(unit) || /times a day|per day|a day/.test(q)) return ((ex.timesPerDay = n), true);
  if (/rep|^x$/.test(unit) || /\breps?\b|repetition|how many times/.test(q)) return ((ex.reps = n), true);
  return false;
}

/** The patient's "I don't know" answer, in the app's words or the reader's ("Ask my therapist"). */
export const NOT_SURE = 'Not sure, ask my PT';
export const isUnsure = (a: string) => /not sure|ask my (pt|therapist|physical therapist)|don.?t know/i.test(a);

/** Reads a side out of an answer like "Both legs" or "Right (operated) leg only". */
export function sideOf(answer: string): Side | null {
  const a = answer.trim().toLowerCase();
  if (SIDES[a]) return SIDES[a];
  if (/\bboth\b/.test(a)) return 'both';
  if (/\beach\b/.test(a)) return 'each';
  const l = /\bleft\b/.test(a);
  const r = /\bright\b/.test(a);
  if (l && !r) return 'left';
  if (r && !l) return 'right';
  return null;
}

/**
 * Applies the patient's answers to the reader's questions. A side answer ("Left") sets the side;
 * anything else is kept in the exercise notes so the patient sees what they chose.
 */
export function applyAnswers(result: SheetResult, answers: Record<number, string>): SheetExercise[] {
  const list = result.exercises.map((e) => ({ ...e }));
  result.questions.forEach((q, i) => {
    const a = answers[i];
    if (!a) return;
    const side = sideOf(a);
    // A question about the whole plan ("Which leg should these exercises be done with?")
    // applies to every exercise that doesn't already say.
    if (q.exerciseIndex == null || !list[q.exerciseIndex]) {
      for (const ex of list) {
        if (ex.side != null) continue;
        if (side) ex.side = side;
        else if (isUnsure(a)) ex.notes = [ex.notes, NOT_SURE].filter(Boolean).join(' · ');
      }
      return;
    }
    const ex = list[q.exerciseIndex];
    if (!side && isUnsure(a)) {
      ex.notes = [ex.notes, NOT_SURE].filter(Boolean).join(' · ');
      return;
    }
    if (side) ex.side = side;
    else if (!applyNumber(ex, q.question, a)) ex.notes = [ex.notes, `${q.question} ${a}`].filter(Boolean).join(' · ');
  });
  return list;
}

export function buildPlan(result: SheetResult, answers: Record<number, string>): Plan {
  const exercises = applyAnswers(result, answers)
    .filter((e) => e.status !== 'removed')
    .map(({ status: _status, ...e }) => ({ ...e, key: keyOf(e) }));
  return {
    exercises,
    clinicName: result.clinicName ?? null,
    therapistName: result.therapistName ?? null,
    safetyNotes: result.safetyNotes,
    otherNotes: result.otherNotes,
    savedAt: new Date().toISOString(),
  };
}

export type Change = 'new' | 'changed' | 'same' | 'removed';

/** What a new sheet does to the plan the patient already has. */
export function diffPlans(oldPlan: Plan | null, next: Plan): { exercise: PlanExercise; change: Change }[] {
  if (!oldPlan) return next.exercises.map((exercise) => ({ exercise, change: 'new' as const }));
  const before = new Map(oldPlan.exercises.map((e) => [e.key, e]));
  const rows: { exercise: PlanExercise; change: Change }[] = next.exercises.map((exercise) => {
    const prev = before.get(exercise.key);
    before.delete(exercise.key);
    if (!prev) return { exercise, change: 'new' as const };
    return { exercise, change: doseLabel(prev) === doseLabel(exercise) ? ('same' as const) : ('changed' as const) };
  });
  for (const gone of before.values()) rows.push({ exercise: gone, change: 'removed' });
  return rows;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const time = (s: number) => (s >= 60 && s % 60 === 0 ? plural(s / 60, 'minute') : `${s} s`);

/** Plain dose like "3 × 10, hold 5 s, right side". Empty when the numbers alone can't say it; show doseAsWritten then. */
export function doseLabel(e: Pick<PlanExercise, 'sets' | 'reps' | 'holdSeconds' | 'durationSeconds' | 'side'>) {
  const parts: string[] = [];
  if (e.durationSeconds) parts.push(time(e.durationSeconds));
  if (e.sets && e.sets > 1 && e.reps) parts.push(`${e.sets} × ${e.reps}`);
  else if (e.reps && !(e.reps === 1 && e.holdSeconds)) parts.push(plural(e.reps, 'rep'));
  if (e.holdSeconds) parts.push(`hold ${time(e.holdSeconds)}`);
  if (!parts.length) return '';
  if (e.side === 'left' || e.side === 'right') parts.push(`${e.side} side`);
  if (e.side === 'each') parts.push('each side');
  if (e.side === 'both') parts.push('both sides');
  return parts.join(', ');
}

const WEEK: Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Exercises due on a given day. Every-other-day exercises count days since the plan was saved. */
export function dueOn(plan: Plan, d = new Date()): PlanExercise[] {
  const wd = WEEK[d.getDay()];
  const start = new Date(plan.savedAt);
  start.setHours(0, 0, 0, 0);
  const day = new Date(d);
  day.setHours(0, 0, 0, 0);
  const sinceStart = Math.round((day.getTime() - start.getTime()) / 86400000);
  return plan.exercises.filter((e) => {
    if (e.days?.length && !e.days.includes(wd)) return false;
    if (e.everyOtherDay && sinceStart % 2 !== 0) return false;
    return true;
  });
}

/** Sessions a day: the most any exercise asks for. Two when the sheet doesn't say (Rick's 11 Dec choice). */
export function sessionsPerDay(exercises: PlanExercise[]) {
  return Math.max(1, ...exercises.map((e) => e.timesPerDay ?? 2));
}

/** One "unit" of work for the session player: how many times to repeat and how long to hold. */
export function steps(e: PlanExercise) {
  return {
    sets: Math.max(1, e.sets ?? 1),
    reps: e.reps ?? 0,
    hold: e.holdSeconds ?? 0,
    duration: e.durationSeconds ?? 0,
    bothSides: e.side === 'each',
  };
}

/** Which exercises go in session k of n: an exercise done t times a day joins the first t sessions spread over the day. */
export function sessionExercises(list: PlanExercise[], k: number, n: number) {
  return list.filter((e) => {
    const t = Math.min(n, e.timesPerDay ?? 2);
    if (t >= n) return true;
    return Array.from({ length: t }, (_, j) => Math.round((j * (n - 1)) / Math.max(1, t - 1))).includes(k);
  });
}

