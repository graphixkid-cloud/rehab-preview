// Talks to the MendPace server (server/ in this repo). The Claude key lives there, never in the app.
import type { Backup } from './backup';
import type { SheetResult } from './plan';

export const API_BASE = process.env.EXPO_PUBLIC_API_BASE ?? 'https://mendpace-api.graphixkid.workers.dev';

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const OFFLINE = "You're offline. Connect to the internet to read a sheet.";

async function call<T>(path: string, token: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_BASE + path, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('offline', OFFLINE, 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data.error ?? 'server',
      data.message ?? 'Something went wrong on our side. Try again in a minute.',
      res.status,
    );
  }
  return data as T;
}

/** A token for a phone with no account yet, so a new patient can scan before signing up. */
export async function deviceSession() {
  let res: Response;
  try {
    res = await fetch(API_BASE + '/v1/device', { method: 'POST' });
  } catch {
    throw new ApiError('offline', OFFLINE, 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? 'server', data.message ?? 'Something went wrong. Try again.', res.status);
  return data as { token: string; expiresAt: number };
}

/** Trades an Apple or Google identity token (they only live minutes) for a MendPace session token. */
export function startSession(identityToken: string, from: 'apple' | 'google' = 'apple') {
  return call<{ token: string; expiresAt: number; userId: string }>(from === 'google' ? '/v1/session/google' : '/v1/session', identityToken);
}

/** Saves what's on this phone with the account and returns it merged with what was already saved. */
export function syncPlan(sessionToken: string, mine: Backup) {
  return call<Backup>('/v1/plan/sync', sessionToken, mine);
}

/** Erases everything saved with the account, for good. */
export function deleteAccount(sessionToken: string) {
  return call<{ ok: true }>('/v1/account/delete', sessionToken);
}

export type SheetImage = { mediaType: 'image/jpeg'; data: string };

export function readSheet(sessionToken: string, images: SheetImage[]) {
  return call<SheetResult>('/v1/read-sheet', sessionToken, { images });
}
