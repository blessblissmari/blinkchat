import { Hono } from 'hono';
import { eq, desc } from 'drizzle-orm';
import type { Env, Vars } from '../env';
import { getDb } from '../db/client';
import { reports, users } from '../db/schema';
import { requireUser } from '../lib/auth';
import { sanitizeText, sanitizeUsername } from '../lib/sanitize';
import { ulid } from '../lib/ids';
import { checkRateLimit } from '../lib/rateLimit';
import { verifyTurnstile } from '../lib/turnstile';

export const reportsRouter = new Hono<{ Bindings: Env; Variables: Vars }>();

function isAdmin(env: Env, username: string): boolean {
  const list = (env.ADMIN_USERNAMES ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(username.toLowerCase());
}

reportsRouter.post('/', async (c) => {
  const userId = requireUser(c);
  const body = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: 'invalid_body' }, 400);
  const captchaOk = await verifyTurnstile(c.env, body.turnstileToken);
  if (!captchaOk) return c.json({ error: 'captcha_failed' }, 400);

  const reason = sanitizeText(body.reason, { maxLength: 500, allowNewlines: true });
  if (!reason) return c.json({ error: 'invalid_reason' }, 400);

  const rl = await checkRateLimit(c.env, userId, {
    scope: 'report',
    windowSeconds: 3600,
    max: 5,
  });
  if (!rl.allowed) return c.json({ error: 'rate_limited' }, 429);

  let targetUserId: string | null = null;
  if (body.targetUsername) {
    const uname = sanitizeUsername(body.targetUsername);
    if (!uname) return c.json({ error: 'invalid_target' }, 400);
    const db = getDb(c.env);
    const u = (
      await db.select({ id: users.id }).from(users).where(eq(users.username, uname)).limit(1)
    )[0];
    if (!u) return c.json({ error: 'target_not_found' }, 404);
    targetUserId = u.id;
  }
  const targetRoomId = typeof body.targetRoomId === 'string' ? body.targetRoomId : null;
  const targetMessageId = typeof body.targetMessageId === 'string' ? body.targetMessageId : null;

  const id = ulid();
  const db = getDb(c.env);
  await db.insert(reports).values({
    id,
    reporterId: userId,
    targetUserId,
    targetRoomId,
    targetMessageId,
    reason,
    status: 'open',
    createdAt: Date.now(),
  });
  return c.json({ id });
});

reportsRouter.get('/', async (c) => {
  const userId = requireUser(c);
  const db = getDb(c.env);
  const me = (await db.select({ username: users.username }).from(users).where(eq(users.id, userId)).limit(1))[0];
  if (!me || !isAdmin(c.env, me.username)) return c.json({ error: 'forbidden' }, 403);

  const rows = await db
    .select()
    .from(reports)
    .orderBy(desc(reports.createdAt))
    .limit(100);
  return c.json({ reports: rows });
});

reportsRouter.post('/:id/resolve', async (c) => {
  const userId = requireUser(c);
  const db = getDb(c.env);
  const me = (await db.select({ username: users.username }).from(users).where(eq(users.id, userId)).limit(1))[0];
  if (!me || !isAdmin(c.env, me.username)) return c.json({ error: 'forbidden' }, 403);
  const id = c.req.param('id');
  await db.update(reports).set({ status: 'resolved' }).where(eq(reports.id, id));
  return c.json({ ok: true });
});
