// What the patient has paid for, and until when. Pure rules with no store or phone calls, so they can be tested on their own.

/** Product ids, the same in App Store Connect and Google Play. Neither store lets an id be changed or reused. */
export const MONTHLY_ID = 'app.mendpace.patient.monthly';
export const PASS_ID = 'app.mendpace.patient.recoverypass';
export const ENTITLEMENT = 'mendpace';

/** On Google Play a plan's id can end in its base plan ("….monthly:monthly"). */
export const productId = (id: string) => id.split(':')[0];

const TRIAL_DAYS = 7;
const PASS_MONTHS = 6;
const DAY = 86400000;
// With no connection a renewal can't be seen yet, so nobody is locked out of their exercises for a few days.
const OFFLINE_GRACE = 3 * DAY;

export type Billing = { kind: 'trial' | 'monthly'; until: string | null };

export type Access =
  | { kind: 'none' }
  | {
      kind: 'trial' | 'monthly' | 'pass';
      since: string;
      /** When it renews or ends. Missing when there's no date (a pretend monthly plan). */
      until?: string | null;
      /** False once the patient has cancelled. */
      willRenew?: boolean;
      /** With a pass: the trial or monthly plan that runs next to it, and keeps charging until the patient cancels it. */
      alongside?: Billing;
      /** A pretend purchase from a test build. */
      test: boolean;
    };

/** The parts of RevenueCat's CustomerInfo these rules read. */
export type PurchaseInfo = {
  subscriptionsByProductIdentifier: Record<
    string,
    { purchaseDate: string; expiresDate: string | null; gracePeriodExpiresDate: string | null; periodType: string; isActive: boolean; willRenew: boolean }
  >;
  nonSubscriptionTransactions: { productIdentifier: string; purchaseDate: string }[];
  entitlements: { active: Record<string, { productIdentifier: string; latestPurchaseDate: string; expirationDate: string | null; willRenew: boolean }> };
};

const ms = (d: string) => new Date(d).getTime();

/** Same day of the month, or the last day when that month is shorter (31 August + 6 months = 28 February). */
function addMonths(at: number, months: number) {
  const d = new Date(at);
  const day = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() !== day) d.setDate(0);
  return d.getTime();
}

/**
 * When the Recovery Pass ends. Apple sends no end date for it, so the 6 months are counted here.
 * A pass bought while another is still running adds its 6 months to the end.
 */
export function passEnd(purchaseDates: string[]): number | null {
  let end: number | null = null;
  for (const at of purchaseDates.map(ms).sort((a, b) => a - b)) end = addMonths(Math.max(end ?? at, at), PASS_MONTHS);
  return end;
}

/** The plan Apple will keep charging for until the patient cancels it, if there is one. */
export function stillBilling(a: Access): Billing | null {
  if (a.kind === 'none') return null;
  if (a.kind === 'pass') return a.alongside ?? null;
  return a.willRenew === false ? null : { kind: a.kind, until: a.until ?? null };
}

/** `where` is the place to cancel: STORE_SUBSCRIPTIONS. */
export function billingNote(b: Billing, where: string) {
  return b.kind === 'trial'
    ? `Your Monthly plan starts billing when your free week ends, unless you cancel it in ${where}.`
    : `Your Monthly plan keeps billing until you cancel it in ${where}.`;
}

/** What Apple and RevenueCat say the patient has right now. A pass counts first, also while a trial or monthly plan still runs. */
export function accessFrom(info: PurchaseInfo, now = Date.now()): Access {
  const subs = Object.values(info.subscriptionsByProductIdentifier).filter((s) => s.isActive);
  const sub = subs.sort((a, b) => ms(b.purchaseDate) - ms(a.purchaseDate))[0];
  let plan: Access = { kind: 'none' };
  if (sub) {
    const until = sub.gracePeriodExpiresDate ?? sub.expiresDate;
    const a: Access = { kind: sub.periodType === 'TRIAL' ? 'trial' : 'monthly', since: sub.purchaseDate, until, willRenew: sub.willRenew, test: false };
    if (currentAccess(a, false, now).kind !== 'none') plan = a;
  }

  const passes = info.nonSubscriptionTransactions.filter((t) => productId(t.productIdentifier) === PASS_ID).map((t) => t.purchaseDate);
  const end = passEnd(passes);
  if (end && end > now) {
    const since = passes.sort((a, b) => ms(b) - ms(a))[0];
    return { kind: 'pass', since, until: new Date(end).toISOString(), willRenew: false, alongside: stillBilling(plan) ?? undefined, test: false };
  }
  if (plan.kind !== 'none') return plan;

  // Access given by hand in RevenueCat. The pass is left out: there it never ends.
  const e = info.entitlements.active[ENTITLEMENT];
  if (e && productId(e.productIdentifier) !== PASS_ID && !subs.length) {
    return { kind: 'monthly', since: e.latestPurchaseDate, until: e.expirationDate, willRenew: e.willRenew, test: false };
  }
  return { kind: 'none' };
}

/** A pretend purchase, for test builds. `before` is what the patient had until now. */
export function pretendAccess(kind: 'trial' | 'monthly' | 'pass', now = Date.now(), before: Access = { kind: 'none' }): Access {
  const until = kind === 'trial' ? now + TRIAL_DAYS * DAY : kind === 'pass' ? addMonths(now, PASS_MONTHS) : null;
  const alongside = kind === 'pass' ? (stillBilling(before) ?? undefined) : undefined;
  return { kind, since: new Date(now).toISOString(), until: until ? new Date(until).toISOString() : null, willRenew: kind !== 'pass', alongside, test: true };
}

/** The saved access as it stands today: ended passes and plans are gone, and pretend purchases don't count in a live build. */
export function currentAccess(a: Access, testBuild: boolean, now = Date.now()): Access {
  if (a.kind === 'none') return a;
  if (a.test && !testBuild) return { kind: 'none' };
  // Pretend purchases saved by builds 2 to 5 have no end date.
  const until = a.until ? ms(a.until) : a.kind === 'trial' ? ms(a.since) + TRIAL_DAYS * DAY : a.kind === 'pass' ? addMonths(ms(a.since), PASS_MONTHS) : null;
  const dated = { ...a, until: until ? new Date(until).toISOString() : null };
  if (!until || until > now) return dated;
  // The pass is over, but a plan next to it may still run.
  if (a.kind === 'pass')
    return a.alongside ? currentAccess({ ...a.alongside, since: a.since, willRenew: true, test: a.test }, testBuild, now) : { kind: 'none' };
  // A pretend trial turns into the monthly plan, as the real one does.
  if (a.test) return { ...dated, kind: 'monthly', until: null };
  return a.willRenew !== false && until + OFFLINE_GRACE > now ? { ...dated, kind: 'monthly' } : { kind: 'none' };
}
