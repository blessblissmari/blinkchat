/**
 * Web Push helper. Uses @pushforge/builder to build the encrypted HTTP request
 * (RFC 8291 / aes128gcm) and sends it via fetch().
 *
 * Subscriptions whose endpoint returns 404/410 are removed from D1.
 */
import { buildPushHTTPRequest } from '@pushforge/builder';
import { eq, inArray } from 'drizzle-orm';
import type { Env } from '../env';
import { getDb } from '../db/client';
import { pushSubscriptions } from '../db/schema';

export interface PushPayload {
  title: string;
  body?: string;
  icon?: string;
  badge?: string;
  tag?: string;
  url?: string;
  data?: Record<string, string | number | boolean | null>;
}

interface SubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

function vapidContact(env: Env): string {
  return env.VAPID_CONTACT || 'mailto:admin@blinkchat.pages.dev';
}

async function vapidJwk(env: Env): Promise<JsonWebKey | null> {
  if (!env.VAPID_PRIVATE_JWK) return null;
  try {
    return JSON.parse(env.VAPID_PRIVATE_JWK) as JsonWebKey;
  } catch {
    return null;
  }
}

async function sendOne(
  env: Env,
  jwk: JsonWebKey,
  sub: SubscriptionRow,
  payload: PushPayload,
): Promise<{ ok: boolean; status: number; remove: boolean }> {
  const { endpoint, headers, body } = await buildPushHTTPRequest({
    privateJWK: jwk,
    subscription: {
      endpoint: sub.endpoint,
      keys: { p256dh: sub.p256dh, auth: sub.auth },
    },
    message: {
      // PushPayload is JSON-compatible but TS can't infer that through our
      // interface; the cast is safe because every field is a primitive,
      // string-keyed object, or array of those.
      payload: { ...payload } as unknown as Parameters<typeof buildPushHTTPRequest>[0]['message']['payload'],
      adminContact: vapidContact(env),
      options: { ttl: 60 * 60 * 24, urgency: 'normal' },
    },
  });
  const res = await fetch(endpoint, { method: 'POST', headers, body });
  // 404/410 = subscription gone for good
  return { ok: res.ok, status: res.status, remove: res.status === 404 || res.status === 410 };
}

/** Send the same payload to every active subscription owned by `userId`. */
export async function sendPushToUser(
  env: Env,
  userId: string,
  payload: PushPayload,
): Promise<{ sent: number; removed: number }> {
  const jwk = await vapidJwk(env);
  if (!jwk) return { sent: 0, removed: 0 };
  const db = getDb(env);
  const subs = (await db
    .select({
      id: pushSubscriptions.id,
      endpoint: pushSubscriptions.endpoint,
      p256dh: pushSubscriptions.p256dh,
      auth: pushSubscriptions.auth,
    })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId))) as SubscriptionRow[];
  if (subs.length === 0) return { sent: 0, removed: 0 };

  const results = await Promise.all(
    subs.map(async (s) => {
      try {
        return { sub: s, ...(await sendOne(env, jwk, s, payload)) };
      } catch {
        return { sub: s, ok: false, status: 0, remove: false };
      }
    }),
  );
  const stale = results.filter((r) => r.remove).map((r) => r.sub.id);
  if (stale.length > 0) {
    await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, stale));
  }
  return {
    sent: results.filter((r) => r.ok).length,
    removed: stale.length,
  };
}

/** Fire-and-forget — used by message hot paths so we don't block on push. */
export function dispatchPushToUser(
  env: Env,
  ctx: { waitUntil: (p: Promise<unknown>) => void } | null,
  userId: string,
  payload: PushPayload,
): void {
  const p = sendPushToUser(env, userId, payload).catch(() => undefined);
  if (ctx) ctx.waitUntil(p);
  // else: DO context — fire-and-forget, the DO stays alive while the promise runs.
}
