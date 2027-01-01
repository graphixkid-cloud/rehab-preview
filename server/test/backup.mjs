// Checks saving, merging and deleting plans against a local server. Never point it at the live one.
//   npx wrangler dev --port 8799 --var SESSION_SECRET:local-only --var TEST_TOKEN:local-test
//   node test/backup.mjs
import assert from "node:assert/strict";
import { SignJWT } from "jose";

const API = "http://localhost:8799";
const now = Math.floor(Date.now() / 1000);
const run = Math.random().toString(36).slice(2);
const token = (sub, iat = now - 60, secret = "local-only") =>
  new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(sub).setIssuer("mendpace-api").setIssuedAt(iat).setExpirationTime(now + 3600).sign(new TextEncoder().encode(secret));
async function post(path, auth, body) {
  const res = await fetch(API + path, { method: "POST", headers: auth ? { authorization: `Bearer ${auth}` } : {}, body: typeof body === "string" ? body : JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}
const sync = (auth, body) => post("/v1/plan/sync", auth, body);
const plan = (savedAt, name) => ({ savedAt, patientName: "Pat Morgan", clinicName: name, exercises: [{ key: "squat" }] });
const log = (at) => ({ date: at.slice(0, 10), at, done: 3, started: 0, skipped: 1, painBefore: 2, painAfter: null });
const empty = { plan: null, logs: [], prefs: { voice: true } };
const T = ["2027-01-01T08:00:00.000Z", "2027-01-02T08:00:00.000Z", "2027-01-03T08:00:00.000Z"];

const a = await token(`google:a-${run}`);
const tests = {
  "no token, a wrong key, and a phone without an account are refused": async () => {
    assert.equal((await sync(null, empty)).status, 401);
    assert.equal((await sync(await token("google:x", now - 60, "other-secret"), empty)).status, 401);
    assert.equal((await sync(await token(`device:${run}`), empty)).status, 403);
    assert.equal((await post("/v1/account/delete", await token(`device:${run}`))).status, 403);
  },
  "a new account has nothing saved": async () => assert.deepEqual((await sync(a, empty)).body, { plan: null, logs: [], prefs: null }),
  "the first phone saves, without the patient's name or the PT's email": async () => {
    const { status, body } = await sync(a, { plan: plan(T[1], "First"), logs: [log(T[1])], prefs: { times: ["8:00 am"], shareEmail: "pt@example.com", appearance: "dark", reminders: true } });
    assert.equal(status, 200);
    assert.equal(body.plan.patientName, undefined);
    assert.deepEqual(body.prefs, { times: ["8:00 am"] });
  },
  "an empty new phone gets it all back and changes nothing": async () => {
    for (let i = 0; i < 2; i++) {
      const { body } = await sync(a, empty);
      assert.equal(body.plan.clinicName, "First");
      assert.equal(body.logs.length, 1);
      assert.deepEqual(body.prefs, { times: ["8:00 am"] });
    }
  },
  "an older plan doesn't replace a newer one, sessions from both are kept once, in order": async () => {
    const { body } = await sync(a, { plan: plan(T[0], "Older"), logs: [log(T[2]), log(T[0]), log(T[1])], prefs: null });
    assert.equal(body.plan.clinicName, "First");
    assert.deepEqual(body.logs.map((l) => l.at), T);
  },
  "a newer plan wins": async () => assert.equal((await sync(a, { plan: plan(T[2], "Newer"), logs: [], prefs: null })).body.plan.clinicName, "Newer"),
  "two phones saving at the same moment both count": async () => {
    const at = Array.from({ length: 10 }, (_, i) => `2027-02-${String(i + 1).padStart(2, "0")}T09:00:00.000Z`);
    await Promise.all(at.map((t) => sync(a, { plan: null, logs: [log(t)], prefs: null })));
    assert.equal((await sync(a, empty)).body.logs.length, 13);
  },
  "another account sees none of it": async () => assert.equal((await sync(await token(`google:b-${run}`), empty)).body.plan, null),
  "broken or huge requests are refused": async () => {
    for (const bad of ["{", "[]", { plan: null }, { plan: { savedAt: "soon", exercises: [] }, logs: [] }, { plan: null, logs: [{ at: T[0], date: "x" }] }, { plan: null, logs: [{ ...log(T[0]), painAfter: 99 }] }])
      assert.equal((await sync(a, bad)).status, 400, JSON.stringify(bad));
    assert.equal((await sync(a, { ...empty, pad: "x".repeat(600 * 1024) })).status, 413);
  },
  "older sessions without the newer fields are accepted": async () =>
    assert.equal((await sync(await token(`google:c-${run}`), { plan: null, logs: [{ date: "2026-12-22", at: T[0], done: 1, skipped: 0, painBefore: null, painAfter: null }], prefs: null })).status, 200),
  "deleting erases it, and a phone still signed in can't bring it back": async () => {
    assert.deepEqual((await post("/v1/account/delete", a)).body, { ok: true });
    assert.equal((await sync(a, { plan: plan(T[2], "Zombie"), logs: [], prefs: null })).status, 401);
    assert.equal((await post("/v1/account/delete", a)).status, 401);
    const again = await token(`google:a-${run}`, now + 30); // signed in again later
    assert.deepEqual((await sync(again, empty)).body, { plan: null, logs: [], prefs: null });
  },
};
let failed = 0;
for (const [name, test] of Object.entries(tests)) {
  try {
    await test();
    console.log("PASS", name);
  } catch (e) {
    failed++;
    console.log("FAIL", name, "\n", e.message);
  }
}
process.exit(failed ? 1 : 0);
