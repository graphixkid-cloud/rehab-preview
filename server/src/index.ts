// MendPace API (Cloudflare Worker). Holds the Anthropic key so it never ships in the app.
//   POST /v1/device      (no account) -> { token, expiresAt }: lets a new patient scan before making an account
//   POST /v1/session     Authorization: Bearer <Sign in with Apple identity token> -> { token, expiresAt, userId }
//   POST /v1/session/google  the same with a Sign in with Google ID token (the Android app)
//   POST /v1/read-sheet  Authorization: Bearer <session token>  { images: [{ mediaType, data(base64) }] } -> SheetResult
//   POST /v1/plan/sync   Authorization: Bearer <session token>  { plan, logs, prefs } -> the same, merged with the saved copy
//   POST /v1/account/delete  Authorization: Bearer <session token> -> { ok }: erases the saved copy for good
// Apple and Google identity tokens only live minutes, so the app trades one for a MendPace session token once.
import { createRemoteJWKSet, jwtVerify, SignJWT } from "jose";
import { MAX_BACKUP_BYTES, parseBackup, type PlanBackup } from "./backup";
import { readSheet, SheetError, type SheetImage } from "./sheet";

export { PlanBackup } from "./backup";

export interface Env {
  ANTHROPIC_API_KEY: string;
  APPLE_BUNDLE_ID: string; // app.mendpace.patient
  GOOGLE_CLIENT_ID?: string; // the web client in Google Cloud project mendpace-purchases; without it Google sign-in is off
  SESSION_SECRET: string; // signs MendPace session tokens
  TEST_TOKEN?: string;
  DEV_TOKEN?: string;
  DEV_TOKEN_SHA256?: string; // hex SHA-256 of the simulator's dev token, so the token itself never leaves Rick's Mac // only in the simulator build on Rick's Mac (app/.env.local), where Apple sign-in can't complete // lets the answer-key test script call without an Apple token
  DAILY_READS?: string; // per-person limit, default 40
  USAGE?: KVNamespace; // optional: counts reads per person per day
  PLANS: DurableObjectNamespace<PlanBackup>; // one saved plan per account
}

const APPLE_JWKS = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));
const GOOGLE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const MAX_IMAGES = 4;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // Anthropic's per-image limit
const MEDIA = new Set(["image/jpeg", "image/png", "image/webp"]);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

const SESSION_DAYS = 180;
const ISSUER = "mendpace-api";

function bearer(req: Request): string | null {
  return req.headers.get("authorization")?.replace(/^Bearer /, "") || null;
}

async function appleUser(token: string, env: Env): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, APPLE_JWKS, {
      issuer: "https://appleid.apple.com",
      audience: env.APPLE_BUNDLE_ID,
    });
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

async function googleUser(token: string, env: Env): Promise<string | null> {
  if (!env.GOOGLE_CLIENT_ID) return null; // jose skips the audience check when it's undefined
  try {
    const { payload } = await jwtVerify(token, GOOGLE_JWKS, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: env.GOOGLE_CLIENT_ID,
    });
    return payload.sub ? `google:${payload.sub}` : null;
  } catch {
    return null;
  }
}

function sessionKey(env: Env): Uint8Array {
  return new TextEncoder().encode(env.SESSION_SECRET);
}

const TEST_USER = (uid: string) => ({ uid, signedInAt: Infinity }); // these tokens never end

/** Who is asking, and when they signed in (seconds). */
async function user(req: Request, env: Env): Promise<{ uid: string; signedInAt: number } | null> {
  const token = bearer(req);
  if (!token) return null;
  if (env.TEST_TOKEN && token === env.TEST_TOKEN) return TEST_USER("test");
  if (env.DEV_TOKEN && token === env.DEV_TOKEN) return TEST_USER("dev");
  if (env.DEV_TOKEN_SHA256) {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    const hex = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
    if (hex === env.DEV_TOKEN_SHA256.toLowerCase()) return TEST_USER("dev");
  }
  try {
    const { payload } = await jwtVerify(token, sessionKey(env), { issuer: ISSUER });
    return payload.sub ? { uid: payload.sub, signedInAt: payload.iat ?? 0 } : null;
  } catch {
    return null;
  }
}

async function issue(uid: string, env: Env): Promise<Response> {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400;
  const session = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(uid)
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(sessionKey(env));
  return json({ token: session, expiresAt, userId: uid });
}

async function startSession(req: Request, env: Env, from: "Apple" | "Google"): Promise<Response> {
  const token = bearer(req);
  const uid = token ? await (from === "Apple" ? appleUser : googleUser)(token, env) : null;
  if (!uid) return json({ error: "signed_out", message: `${from} sign-in didn't go through. Try again.` }, 401);
  return issue(uid, env);
}

/** A token for a phone with no account yet. Capped per network address per day so it can't be farmed. */
async function deviceSession(req: Request, env: Env): Promise<Response> {
  const ip = req.headers.get("cf-connecting-ip") ?? "unknown";
  if (env.USAGE) {
    const key = `devices:${ip}:${new Date().toISOString().slice(0, 10)}`;
    const used = Number((await env.USAGE.get(key)) ?? 0);
    if (used >= 60) return json({ error: "limit", message: "Too many new setups from this network today. Try again tomorrow." }, 429);
    await env.USAGE.put(key, String(used + 1), { expirationTtl: 60 * 60 * 48 });
  }
  return issue("device:" + crypto.randomUUID(), env);
}

async function underLimit(env: Env, uid: string): Promise<boolean> {
  if (!env.USAGE) return true;
  const key = `reads:${uid}:${new Date().toISOString().slice(0, 10)}`;
  const used = Number((await env.USAGE.get(key)) ?? 0);
  const cap = uid.startsWith("device:") ? 15 : Number(env.DAILY_READS ?? 40);
  if (used >= cap) return false;
  await env.USAGE.put(key, String(used + 1), { expirationTtl: 60 * 60 * 48 });
  return true;
}

function parseImages(body: unknown): SheetImage[] | string {
  const images = (body as { images?: unknown })?.images;
  if (!Array.isArray(images) || images.length === 0) return "Send at least one photo.";
  if (images.length > MAX_IMAGES) return `Send at most ${MAX_IMAGES} pages at once.`;
  for (const img of images) {
    if (typeof img?.data !== "string" || !MEDIA.has(img?.mediaType)) return "Each photo needs mediaType and base64 data.";
    if ((img.data.length * 3) / 4 > MAX_IMAGE_BYTES) return "A photo is larger than 5 MB. Send it smaller.";
  }
  return images as SheetImage[];
}

const signedOut = (message: string) => json({ error: "signed_out", message }, 401);
const DELETED = "This account was deleted. Sign in again to start a new one.";

async function syncPlan(req: Request, env: Env): Promise<Response> {
  const who = await user(req, env);
  if (!who) return signedOut("Sign in again to save your plan.");
  // A phone without an account has nobody to give the plan back to.
  if (who.uid.startsWith("device:")) return json({ error: "no_account", message: "Sign in to save your plan." }, 403);
  const text = await req.text();
  if (text.length > MAX_BACKUP_BYTES) return json({ error: "too_big", message: "This plan is too big to save." }, 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  const sent = parseBackup(body);
  if (!sent) return json({ error: "bad_request", message: "The plan couldn't be saved. Try again." }, 400);
  const merged = await env.PLANS.getByName(who.uid).sync(sent, who.signedInAt);
  return merged ? json(merged) : signedOut(DELETED);
}

async function deleteAccount(req: Request, env: Env): Promise<Response> {
  const who = await user(req, env);
  if (!who) return signedOut("Sign in again to delete your account.");
  if (who.uid.startsWith("device:")) return json({ error: "no_account", message: "There is no account to delete." }, 403);
  const erased = await env.PLANS.getByName(who.uid).erase(who.signedInAt, Math.floor(Date.now() / 1000));
  return erased ? json({ ok: true }) : signedOut(DELETED);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/health") return json({ ok: true });
    if (url.pathname === "/v1/session" && req.method === "POST") return startSession(req, env, "Apple");
    if (url.pathname === "/v1/session/google" && req.method === "POST") return startSession(req, env, "Google");
    if (url.pathname === "/v1/device" && req.method === "POST") return deviceSession(req, env);
    if (url.pathname === "/v1/plan/sync" && req.method === "POST") return syncPlan(req, env);
    if (url.pathname === "/v1/account/delete" && req.method === "POST") return deleteAccount(req, env);
    if (url.pathname !== "/v1/read-sheet" || req.method !== "POST") return json({ error: "not_found" }, 404);

    const uid = (await user(req, env))?.uid;
    if (!uid) return json({ error: "signed_out", message: "Sign in again to read a sheet." }, 401);
    if (!(await underLimit(env, uid)))
      return json({ error: "limit", message: "You've read a lot of sheets today. Try again tomorrow." }, 429);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ error: "bad_request", message: "The upload was cut off. Try again." }, 400);
    }
    const images = parseImages(body);
    if (typeof images === "string") return json({ error: "bad_request", message: images }, 400);

    try {
      return json(await readSheet(env.ANTHROPIC_API_KEY, images));
    } catch (err) {
      if (err instanceof SheetError) return json({ error: err.code, message: err.message }, 422);
      console.error(err);
      return json({ error: "server", message: "Couldn't read the sheet just now. Try again in a minute." }, 502);
    }
  },
};
