// The saved copy of one patient's plan, sessions and choices, so a new phone can pick up where the old one stopped.
// One Durable Object per account: two phones saving at once are handled one after the other, and deleting is one call.
// Keep the merge rules in step with app/src/lib/backup.ts.
import { DurableObject } from "cloudflare:workers";

export type Log = { date: string; at: string; done: number; started: number; skipped: number; painBefore: number | null; painAfter: number | null };
export type SavedPlan = { savedAt: string; exercises: unknown[] } & Record<string, unknown>;
export type Backup = { plan: SavedPlan | null; logs: Log[]; prefs: Record<string, unknown> | null };

export const MAX_BACKUP_BYTES = 512 * 1024;
const MAX_LOGS = 3000;

// Not the PT's email address, and not what only makes sense on one phone (light or dark, whether reminders are allowed).
const PREFS = ["demonstrator", "whoDone", "dayDone", "times", "pace", "voice", "accountAsked", "accountAskedAgain", "shareAsked"];

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isTime = (v: unknown): v is string => typeof v === "string" && v.length < 40 && !Number.isNaN(Date.parse(v));
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 1000;
const isPain = (v: unknown) => v === null || (typeof v === "number" && v >= 0 && v <= 10);

/** What the app sent, with only the fields we mean to keep. Null when it isn't a backup. */
export function parseBackup(body: unknown): Backup | null {
  if (!isObject(body) || !Array.isArray(body.logs) || body.logs.length > MAX_LOGS) return null;
  let plan: SavedPlan | null = null;
  if (body.plan != null) {
    if (!isObject(body.plan) || !isTime(body.plan.savedAt) || !Array.isArray(body.plan.exercises)) return null;
    plan = { ...body.plan } as SavedPlan;
    delete plan.patientName; // no name next to health information
  }
  const logs: Log[] = [];
  for (const l of body.logs) {
    if (!isObject(l) || !isTime(l.at) || typeof l.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(l.date)) return null;
    const started = l.started ?? 0; // older sessions don't have it
    const painBefore = l.painBefore ?? null;
    const painAfter = l.painAfter ?? null;
    if (!isCount(l.done) || !isCount(started) || !isCount(l.skipped) || !isPain(painBefore) || !isPain(painAfter)) return null;
    logs.push({ date: l.date, at: l.at, done: l.done, started, skipped: l.skipped, painBefore: painBefore as number | null, painAfter: painAfter as number | null });
  }
  const prefs = isObject(body.prefs) ? Object.fromEntries(Object.entries(body.prefs).filter(([k]) => PREFS.includes(k))) : null;
  return { plan, logs, prefs };
}

/** The newest plan wins, and every session from both is kept. Nothing missing from `sent` is ever taken as deleted. */
export function merge(saved: Backup, sent: Backup): Backup {
  const plan = !sent.plan ? saved.plan : !saved.plan || Date.parse(sent.plan.savedAt) >= Date.parse(saved.plan.savedAt) ? sent.plan : saved.plan;
  const byTime = new Map([...saved.logs, ...sent.logs].map((l) => [l.at, l]));
  const logs = [...byTime.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(-MAX_LOGS);
  // A phone with no plan yet has only the starting choices, which must not replace the real ones.
  return { plan, logs, prefs: sent.plan && sent.prefs ? sent.prefs : saved.prefs };
}

export class PlanBackup extends DurableObject {
  /** Null when the account was deleted after this phone signed in: that phone must not bring the data back. */
  async sync(sent: Backup, signedInAt: number): Promise<Backup | null> {
    const deletedAt = await this.ctx.storage.get<number>("deletedAt");
    if (deletedAt !== undefined && signedInAt <= deletedAt) return null;
    const saved: Backup = {
      plan: (await this.ctx.storage.get<SavedPlan>("plan")) ?? null,
      logs: (await this.ctx.storage.get<Log[]>("logs")) ?? [],
      prefs: (await this.ctx.storage.get<Record<string, unknown>>("prefs")) ?? null,
    };
    const next = merge(saved, sent);
    // Nothing to save: don't write, or every look from an empty phone would leave something behind.
    if (JSON.stringify(next) !== JSON.stringify(saved)) await this.ctx.storage.put({ ...next });
    return next;
  }

  /** Erases everything. Only the time stays, so that phones still signed in are signed out. */
  async erase(signedInAt: number, now: number): Promise<boolean> {
    const deletedAt = await this.ctx.storage.get<number>("deletedAt");
    if (deletedAt !== undefined && signedInAt <= deletedAt) return false;
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.put("deletedAt", now);
    return true;
  }
}
