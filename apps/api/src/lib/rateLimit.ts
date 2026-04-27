/** KV-backed sliding-window-ish rate limiter. Light, not airtight. */
import type { Env } from '../env';

export interface RateLimitOpts {
  scope: string; // e.g. "msg" or "friend"
  windowSeconds: number;
  max: number;
}

export async function checkRateLimit(
  env: Env,
  userId: string,
  opts: RateLimitOpts,
): Promise<{ allowed: boolean; remaining: number }> {
  const bucket = Math.floor(Date.now() / 1000 / opts.windowSeconds);
  const key = `rl:${opts.scope}:${userId}:${bucket}`;
  const cur = parseInt((await env.KV.get(key)) ?? '0', 10);
  if (cur >= opts.max) return { allowed: false, remaining: 0 };
  await env.KV.put(key, String(cur + 1), { expirationTtl: opts.windowSeconds * 2 });
  return { allowed: true, remaining: opts.max - cur - 1 };
}
