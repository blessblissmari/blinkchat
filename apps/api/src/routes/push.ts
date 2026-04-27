import { Hono } from 'hono';
import { and, eq } from 'drizzle-orm';
import type { Env, Vars } from '../env';
import { getDb } from '../db/client';
import { pushSubscriptions } from '../db/schema';
import { requireUser } from '../lib/auth';
import { ulid } from '../lib/ids';
import { sendPushToUser } from '../lib/push';

export const pushRouter = new Hono<{ Bindings: Env; Variables: Vars }>();

pushRouter.get('/config', (c) => {
  return c.json({
    vapidPublicKey: c.env.VAPID_PUBLIC_KEY ?? null,
    enabled: Boolean(c.env.VAPID_PUBLIC_KEY && c.env.VAPID_PRIVATE_JWK),
  });
});

interface SubscribeBody {
  endpoint?: string;
  keys?: { p256dh?: string; auth?: string };
}

pushRouter.post('/subscribe', async (c) => {
  const userId = requireUser(c);
  const body = (await c.req.json().catch(() => ({}))) as SubscribeBody;
  const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
  const p256dh = typeof body.keys?.p256dh === 'string' ? body.keys.p256dh : '';
  const auth = typeof body.keys?.auth === 'string' ? body.keys.auth : '';
  if (!endpoint || !p256dh || !auth) {
    return c.json({ error: 'invalid_subscription' }, 400);
  }
  if (!/^https:\/\//.test(endpoint)) {
    return c.json({ error: 'invalid_endpoint' }, 400);
  }
  const ua = c.req.header('user-agent')?.slice(0, 200) ?? null;
  const now = Date.now();
  const db = getDb(c.env);
  const existing = (
    await db
      .select({ id: pushSubscriptions.id, userId: pushSubscriptions.userId })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, endpoint))
      .limit(1)
  )[0];
  if (existing) {
    await db
      .update(pushSubscriptions)
      .set({ userId, p256dh, auth, userAgent: ua, lastSeenAt: now })
      .where(eq(pushSubscriptions.id, existing.id));
    return c.json({ ok: true, id: existing.id });
  }
  const id = ulid();
  await db.insert(pushSubscriptions).values({
    id,
    userId,
    endpoint,
    p256dh,
    auth,
    userAgent: ua,
    createdAt: now,
    lastSeenAt: now,
  });
  return c.json({ ok: true, id });
});

pushRouter.post('/unsubscribe', async (c) => {
  const userId = requireUser(c);
  const body = (await c.req.json().catch(() => ({}))) as { endpoint?: string };
  const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
  if (!endpoint) return c.json({ error: 'invalid_endpoint' }, 400);
  const db = getDb(c.env);
  await db
    .delete(pushSubscriptions)
    .where(
      and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, userId)),
    );
  return c.json({ ok: true });
});

pushRouter.post('/test', async (c) => {
  const userId = requireUser(c);
  const r = await sendPushToUser(c.env, userId, {
    title: 'Братик',
    body: 'Тестовое уведомление — пуши работают.',
    icon: '/icon.svg',
    tag: 'bc-test',
    url: '/',
  });
  return c.json(r);
});
