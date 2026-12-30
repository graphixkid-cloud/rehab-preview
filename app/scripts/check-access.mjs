// Checks the purchase rules with made-up RevenueCat data. Run from app/: node scripts/check-access.mjs
import assert from 'node:assert/strict';

import { accessFrom, currentAccess, MONTHLY_ID, PASS_ID, passEnd, pretendAccess, stillBilling } from '../src/lib/access.ts';

const DAY = 86400000;
const now = new Date('2027-01-15T12:00:00').getTime();
const at = (days) => new Date(now + days * DAY).toISOString();
const sub = (o) => ({ purchaseDate: at(-3), expiresDate: at(4), gracePeriodExpiresDate: null, periodType: 'NORMAL', isActive: true, willRenew: true, ...o });
const info = ({ s, passes = [], ent } = {}) => ({
  subscriptionsByProductIdentifier: s ? { [MONTHLY_ID]: s } : {},
  nonSubscriptionTransactions: passes.map((purchaseDate) => ({ productIdentifier: PASS_ID, purchaseDate })),
  entitlements: { active: ent ? { mendpace: ent } : {} },
});
const ymd = (t) => new Date(t).toLocaleDateString('en-CA');
let n = 0;
const check = (name, fn) => {
  fn();
  n++;
  console.log('ok  ' + name);
};

check('nothing bought', () => assert.equal(accessFrom(info(), now).kind, 'none'));
check('free trial', () => assert.equal(accessFrom(info({ s: sub({ periodType: 'TRIAL' }) }), now).kind, 'trial'));
check('monthly', () => assert.equal(accessFrom(info({ s: sub() }), now).kind, 'monthly'));
check('monthly, ended or refunded', () => assert.equal(accessFrom(info({ s: sub({ isActive: false }) }), now).kind, 'none'));
check('monthly, cancelled but paid until later', () => {
  const a = accessFrom(info({ s: sub({ willRenew: false }) }), now);
  assert.equal(a.kind, 'monthly');
  assert.equal(currentAccess(a, false, now + 5 * DAY).kind, 'none');
});
check('monthly, billing problem inside Apple’s grace period', () =>
  assert.equal(accessFrom(info({ s: sub({ expiresDate: at(-1), gracePeriodExpiresDate: at(5) }) }), now).until, at(5)));
check('pass is a pass, not monthly', () => assert.equal(accessFrom(info({ passes: [at(-10)] }), now).kind, 'pass'));
check('pass ends after 6 months, even when RevenueCat still says active', () => {
  const ent = { productIdentifier: PASS_ID, latestPurchaseDate: at(-190), expirationDate: null, willRenew: false };
  assert.equal(accessFrom(info({ passes: [at(-190)], ent }), now).kind, 'none');
});
check('saved pass ends with no connection', () => {
  const a = accessFrom(info({ passes: [at(-10)] }), now);
  assert.equal(currentAccess(a, false, now + 160 * DAY).kind, 'pass');
  assert.equal(currentAccess(a, false, now + 180 * DAY).kind, 'none');
});
check('second pass adds 6 months', () => assert.equal(ymd(passEnd(['2027-04-10T12:00:00', '2027-01-10T12:00:00'])), '2028-01-10'));
check('second pass after a gap starts fresh', () => assert.equal(ymd(passEnd(['2026-01-10T12:00:00', '2027-01-10T12:00:00'])), '2027-07-10'));
check('31 August + 6 months', () => assert.equal(ymd(passEnd(['2026-08-31T12:00:00'])), '2027-02-28'));
check('pass bought during the free trial: the pass counts, and the trial still turns into Monthly', () => {
  const a = accessFrom(info({ s: sub({ periodType: 'TRIAL' }), passes: [at(0)] }), now);
  assert.equal(a.kind, 'pass');
  assert.equal(ymd(a.until), '2027-07-15');
  assert.deepEqual(stillBilling(a), { kind: 'trial', until: at(4) });
});
check('pass bought during Monthly: the pass counts, and Monthly still bills', () => {
  const a = accessFrom(info({ s: sub(), passes: [at(0)] }), now);
  assert.equal(a.kind, 'pass');
  assert.deepEqual(stillBilling(a), { kind: 'monthly', until: at(4) });
});
check('Monthly cancelled after the pass was bought: nothing bills any more', () => {
  const a = accessFrom(info({ s: sub({ willRenew: false }), passes: [at(-1)] }), now);
  assert.equal(a.kind, 'pass');
  assert.equal(stillBilling(a), null);
});
check('Monthly over, pass still running', () => {
  const a = accessFrom(info({ s: sub({ isActive: false }), passes: [at(-10)] }), now);
  assert.equal(a.kind, 'pass');
  assert.equal(stillBilling(a), null);
});
check('pass over, Monthly still running', () => assert.equal(accessFrom(info({ s: sub(), passes: [at(-190)] }), now).kind, 'monthly'));
check('saved pass ends offline while Monthly still runs: not locked out', () => {
  const a = accessFrom(info({ s: sub({ expiresDate: at(20) }), passes: [at(-175)] }), now);
  assert.equal(a.kind, 'pass');
  assert.equal(currentAccess(a, false, now + 15 * DAY).kind, 'monthly');
  assert.equal(currentAccess(a, false, now + 30 * DAY).kind, 'none');
});
check('what still bills, without a pass', () => {
  assert.equal(stillBilling({ kind: 'none' }), null);
  assert.equal(stillBilling(accessFrom(info({ s: sub({ periodType: 'TRIAL' }) }), now)).kind, 'trial');
  assert.equal(stillBilling(accessFrom(info({ s: sub({ willRenew: false }) }), now)), null);
  assert.equal(stillBilling(accessFrom(info({ passes: [at(-10)] }), now)), null);
});
check('access given by hand in RevenueCat', () => {
  const ent = { productIdentifier: 'rc_promo_mendpace_monthly', latestPurchaseDate: at(-1), expirationDate: at(29), willRenew: false };
  assert.equal(accessFrom(info({ ent }), now).kind, 'monthly');
});
check('offline: a renewing plan gets 3 more days, then stops', () => {
  const a = accessFrom(info({ s: sub({ periodType: 'TRIAL' }) }), now);
  assert.equal(currentAccess(a, false, now + 5 * DAY).kind, 'monthly');
  assert.equal(currentAccess(a, false, now + 8 * DAY).kind, 'none');
});
check('pretend purchases do not count in a live build', () => {
  for (const k of ['trial', 'monthly', 'pass']) assert.equal(currentAccess(pretendAccess(k, now), false, now).kind, 'none');
  assert.equal(currentAccess({ kind: 'monthly', since: at(-1), test: true }, false, now).kind, 'none');
});
check('pretend purchases still work in a test build', () => {
  assert.equal(currentAccess(pretendAccess('trial', now), true, now + 6 * DAY).kind, 'trial');
  assert.equal(currentAccess(pretendAccess('trial', now), true, now + 8 * DAY).kind, 'monthly');
  assert.equal(currentAccess(pretendAccess('pass', now), true, now + 200 * DAY).kind, 'none');
});
check('pretend pass bought during a pretend trial', () => {
  const a = pretendAccess('pass', now, pretendAccess('trial', now));
  assert.equal(currentAccess(a, true, now).kind, 'pass');
  assert.equal(stillBilling(a).kind, 'trial');
});
check('saved by builds 2 to 5, with no end date', () => {
  assert.equal(currentAccess({ kind: 'trial', since: at(-2), test: true }, true, now).until, at(5));
  assert.equal(currentAccess({ kind: 'pass', since: at(-2), test: true }, true, now).kind, 'pass');
});
console.log(`\n${n} checks passed`);
