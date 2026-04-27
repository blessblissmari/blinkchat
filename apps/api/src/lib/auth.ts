import type { Context } from 'hono';
import { setCookie, deleteCookie, getCookie } from 'hono/cookie';
import type { Env, Vars } from '../env';
import { randomToken } from './crypto';

const COOKIE_NAME = 'bc_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

interface SessionRecord {
  userId: string;
  createdAt: number;
}

export async function createSession(
  env: Env,
  c: Context<{ Bindings: Env; Variables: Vars }>,
  userId: string,
): Promise<string> {
  const token = randomToken(32);
  const record: SessionRecord = { userId, createdAt: Date.now() };
  await env.KV.put(`sess:${token}`, JSON.stringify(record), {
    expirationTtl: SESSION_TTL_SECONDS,
  });
  const isHttps = new URL(c.req.url).protocol === 'https:';
  setCookie(c, COOKIE_NAME, token, {
    httpOnly: true,
    secure: isHttps,
    // In prod the API and Pages live on different subdomains, so we need
    // `SameSite=None; Secure`. Locally we keep `Lax` so cookies work over http.
    sameSite: isHttps ? 'None' : 'Lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
  return token;
}

export async function destroySession(
  env: Env,
  c: Context<{ Bindings: Env; Variables: Vars }>,
): Promise<void> {
  const token = getCookie(c, COOKIE_NAME);
  if (token) await env.KV.delete(`sess:${token}`);
  deleteCookie(c, COOKIE_NAME, { path: '/' });
}

export async function readSession(
  env: Env,
  c: Context<{ Bindings: Env; Variables: Vars }>,
): Promise<string | null> {
  const token = getCookie(c, COOKIE_NAME);
  if (!token) return null;
  const raw = await env.KV.get(`sess:${token}`);
  if (!raw) return null;
  try {
    const rec = JSON.parse(raw) as SessionRecord;
    return rec.userId ?? null;
  } catch {
    return null;
  }
}

/** Hono middleware to attach userId to context (or null). */
export async function authMiddleware(
  c: Context<{ Bindings: Env; Variables: Vars }>,
  next: () => Promise<void>,
): Promise<void> {
  const userId = await readSession(c.env, c);
  c.set('userId', userId);
  await next();
}

export function requireUser(c: Context<{ Bindings: Env; Variables: Vars }>): string {
  const userId = c.get('userId');
  if (!userId) {
    throw new Response(JSON.stringify({ error: 'unauthorized' }), {
      status: 401,
      headers: { 'content-type': 'application/json' },
    });
  }
  return userId;
}
