import { Hono } from 'hono';
import { eq, sql } from 'drizzle-orm';
import type { Env, Vars } from '../env';
import { getDb } from '../db/client';
import { users, profiles } from '../db/schema';
import { hashPassword, verifyPassword } from '../lib/crypto';
import { ulid } from '../lib/ids';
import { sanitizeUsername, sanitizeText } from '../lib/sanitize';
import { createSession, destroySession, requireUser } from '../lib/auth';
import { verifyTurnstile } from '../lib/turnstile';
import { checkRateLimit } from '../lib/rateLimit';
import { isAdminUsername } from '../lib/admin';

export const authRouter = new Hono<{ Bindings: Env; Variables: Vars }>();

authRouter.post('/register', async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: 'invalid_body' }, 400);

  const captchaOk = await verifyTurnstile(c.env, body.turnstileToken);
  if (!captchaOk) return c.json({ error: 'captcha_failed' }, 400);

  const username = sanitizeUsername(body.username);
  const password: string | undefined = typeof body.password === 'string' ? body.password : undefined;
  const displayName = sanitizeText(body.displayName ?? body.username, { maxLength: 30 });
  if (!username) return c.json({ error: 'invalid_username' }, 400);
  if (!password || password.length < 8) return c.json({ error: 'password_too_short' }, 400);
  if (password.length > 200) return c.json({ error: 'password_too_long' }, 400);

  const db = getDb(c.env);
  const existing = await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
  if (existing.length > 0) return c.json({ error: 'username_taken' }, 409);

  const { hash, salt } = await hashPassword(password);
  const id = ulid();
  const now = Date.now();
  await db.insert(users).values({
    id,
    username,
    displayName: displayName || username,
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: now,
  });

  // Auto-grant: every new account gets `founder`; the first 100 accounts also
  // pick up `early`. We count via the cheapest-possible aggregate.
  const startBadges = ['founder'];
  const total = (
    await db.select({ c: sql<number>`count(*)`.as('c') }).from(users)
  )[0]?.c;
  if (typeof total === 'number' && total <= 100) startBadges.push('early');

  await db.insert(profiles).values({
    userId: id,
    status: 'online',
    theme: 'msn-classic',
    favGifs: '[]',
    badges: JSON.stringify(startBadges),
    soundEnabled: 1,
    updatedAt: now,
  });

  await createSession(c.env, c, id);
  return c.json({ id, username, displayName: displayName || username });
});

authRouter.post('/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: 'invalid_body' }, 400);

  const captchaOk = await verifyTurnstile(c.env, body.turnstileToken);
  if (!captchaOk) return c.json({ error: 'captcha_failed' }, 400);

  const username = sanitizeUsername(body.username);
  const password: string | undefined = typeof body.password === 'string' ? body.password : undefined;
  if (!username || !password) return c.json({ error: 'invalid_credentials' }, 400);

  const rl = await checkRateLimit(c.env, `ip:${c.req.header('cf-connecting-ip') ?? 'anon'}`, {
    scope: 'login',
    windowSeconds: 60,
    max: 10,
  });
  if (!rl.allowed) return c.json({ error: 'rate_limited' }, 429);

  const db = getDb(c.env);
  const found = await db
    .select()
    .from(users)
    .where(eq(users.username, username))
    .limit(1);
  const u = found[0];
  if (!u) return c.json({ error: 'invalid_credentials' }, 401);
  const ok = await verifyPassword(password, u.passwordHash, u.passwordSalt);
  if (!ok) return c.json({ error: 'invalid_credentials' }, 401);

  await createSession(c.env, c, u.id);
  return c.json({ id: u.id, username: u.username, displayName: u.displayName });
});

authRouter.post('/logout', async (c) => {
  await destroySession(c.env, c);
  return c.json({ ok: true });
});

authRouter.get('/me', async (c) => {
  const userId = requireUser(c);
  const db = getDb(c.env);
  const rows = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarUrl: profiles.avatarUrl,
      bio: profiles.bio,
      mood: profiles.mood,
      status: profiles.status,
      statusText: profiles.statusText,
      theme: profiles.theme,
      favGifs: profiles.favGifs,
      badges: profiles.badges,
      soundEnabled: profiles.soundEnabled,
      vanity: profiles.vanity,
    })
    .from(users)
    .innerJoin(profiles, eq(profiles.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);
  const r = rows[0];
  if (!r) return c.json({ error: 'not_found' }, 404);
  const badges = JSON.parse(r.badges ?? '[]') as string[];
  return c.json({
    ...r,
    favGifs: JSON.parse(r.favGifs ?? '[]'),
    badges,
    soundEnabled: r.soundEnabled === 1,
    isAdmin: isAdminUsername(c.env, r.username),
    isPlus: badges.includes('plus'),
  });
});
