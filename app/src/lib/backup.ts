// The copy of the plan, sessions and choices kept with the patient's account, so a new phone picks up where the old one stopped.
// Pure functions. Keep the merge rules in step with server/src/backup.ts.
import type { Plan } from './plan';
import type { Prefs, SessionLog } from './store';

/** Not the PT's email address, and not what only makes sense on one phone (appearance, reminders). */
const SHARED = ['demonstrator', 'whoDone', 'dayDone', 'times', 'pace', 'voice', 'accountAsked', 'accountAskedAgain', 'shareAsked'] as const;
type SharedPrefs = Partial<Pick<Prefs, (typeof SHARED)[number]>>;

export type Backup = { plan: Plan | null; logs: SessionLog[]; prefs: SharedPrefs | null };
export type OnPhone = { plan: Plan | null; logs: SessionLog[]; prefs: Prefs };

export const NOTHING: Backup = { plan: null, logs: [], prefs: null };

/** What to send. The patient's name stays on the phone. */
export function outgoing({ plan, logs, prefs }: OnPhone): Backup {
  return {
    plan: plan ? { ...plan, patientName: undefined } : null,
    logs: logs.slice(-3000), // the most the server takes: years of sessions
    prefs: Object.fromEntries(SHARED.map((k) => [k, prefs[k]])),
  };
}

/** The newest plan wins and every session from both is kept. Gives back the same objects when nothing changes. */
export function mergeIn<T extends OnPhone>(phone: T, saved: Backup): T {
  const plan = saved.plan && (!phone.plan || Date.parse(saved.plan.savedAt) > Date.parse(phone.plan.savedAt)) ? saved.plan : phone.plan;
  const have = new Set(phone.logs.map((l) => l.at));
  const more = saved.logs.filter((l) => !have.has(l.at));
  const logs = more.length ? [...phone.logs, ...more].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) : phone.logs;
  // Only a phone with no plan yet takes over the choices. Its reminders still need this phone's permission.
  const prefs = !phone.plan && saved.plan && saved.prefs ? { ...phone.prefs, ...saved.prefs, reminders: false } : phone.prefs;
  return plan === phone.plan && logs === phone.logs && prefs === phone.prefs ? phone : { ...phone, plan, logs, prefs };
}

/** When a plan is saved. Always later than the one it replaces, even if this phone's clock was set back. */
export function savedAfter(next: Plan, old: Plan | null): Plan {
  const before = old ? Date.parse(old.savedAt) : 0;
  return Date.parse(next.savedAt) > before ? next : { ...next, savedAt: new Date(before + 1).toISOString() };
}
