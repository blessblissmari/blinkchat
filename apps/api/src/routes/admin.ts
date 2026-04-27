/**
 * Admin-only endpoints for badge management.
 *
 *   GET    /api/admin/badges                      catalog
 *   POST   /api/admin/badges                      upsert (label / emoji / kind)
 *   DELETE /api/admin/badges/:id                  remove from catalog
 *   POST   /api/admin/users/:username/badges      grant
 *   DELETE /api/admin/users/:username/badges/:id  revoke
 *   GET    /api/admin/users/:username/badges      list (catalog + ownership)
 *   GET    /api/admin/audit                       last 100 audit rows
 */
import { Hono } from 'hono';
import { eq, desc } from 'drizzle-orm';
import type { Env, Vars } from '../env';
import { getDb } from '../db/client';
import { badges, badgeAudit, users } from '../db/schema';
import { requireUser } from '../lib/auth';
import { isAdminUser } from '../lib/admin';
import { sanitizeText, sanitizeUsername } from '../lib/sanitize';
import { grantBadge, revokeBadge, readUserBadges } from '../lib/badges';

export const adminRouter = new Hono<{ Bindings: Env; Variables: Vars }>();

adminRouter.use('*', async (c, next) => {
  const userId = requireUser(c);
  const ok = await isAdminUser(c.env, userId);
  if (!ok) return c.json({ error: 'forbidden' }, 403);
  await next();
});

function sanitizeBadgeId(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const v = input.trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,32}$/.test(v)) return null;
  return v;
}

adminRouter.get('/badges', async (c) => {
  const db = getDb(c.env);
  const rows = await db.select().from(badges).orderBy(badges.id);
  return c.json({ badges: rows });
});

adminRouter.post('/badges', async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: 'invalid_body' }, 400);
  const id = sanitizeBadgeId(body.id);
  if (!id) return c.json({ error: 'invalid_id' }, 400);
  const label = sanitizeText(body.label, { maxLength: 32, allowNewlines: false });
  if (!label) return c.json({ error: 'invalid_label' }, 400);
  const description = sanitizeText(body.description, { maxLength: 200, allowNewlines: false });
  const emoji = sanitizeText(body.emoji, { maxLength: 8, allowNewlines: false });
  const kind: 'classic' | 'plus' = body.kind === 'plus' ? 'plus' : 'classic';

  const db = getDb(c.env);
  const existing = (await db.select().from(badges).where(eq(badges.id, id)).limit(1))[0];
  if (existing) {
    await db.update(badges)
      .set({ label, description: description || null, emoji: emoji || null, kind })
      .where(eq(badges.id, id));
  } else {
    await db.insert(badges).values({
      id,
      label,
      description: description || null,
      emoji: emoji || null,
      kind,
      createdAt: Date.now(),
    });
  }
  return c.json({ ok: true, id });
});

adminRouter.delete('/badges/:id', async (c) => {
  const id = sanitizeBadgeId(c.req.param('id'));
  if (!id) return c.json({ error: 'invalid_id' }, 400);
  const db = getDb(c.env);
  await db.delete(badges).where(eq(badges.id, id));
  return c.json({ ok: true });
});

async function userByUsername(env: Env, username: string) {
  const db = getDb(env);
  return (
    await db
      .select({ id: users.id, username: users.username })
      .from(users)
      .where(eq(users.username, username))
      .limit(1)
  )[0];
}

adminRouter.get('/users/:username/badges', async (c) => {
  const username = sanitizeUsername(c.req.param('username'));
  if (!username) return c.json({ error: 'invalid_username' }, 400);
  const target = await userByUsername(c.env, username);
  if (!target) return c.json({ error: 'not_found' }, 404);

  const owned = await readUserBadges(c.env, target.id);
  const db = getDb(c.env);
  const catalog = await db.select().from(badges).orderBy(badges.id);
  return c.json({
    user: { id: target.id, username: target.username },
    badges: catalog.map((b) => ({ ...b, owned: owned.includes(b.id) })),
  });
});

adminRouter.post('/users/:username/badges', async (c) => {
  const actorId = requireUser(c);
  const username = sanitizeUsername(c.req.param('username'));
  if (!username) return c.json({ error: 'invalid_username' }, 400);
  const body = await c.req.json().catch(() => null);
  const id = sanitizeBadgeId(body?.id);
  if (!id) return c.json({ error: 'invalid_id' }, 400);

  const target = await userByUsername(c.env, username);
  if (!target) return c.json({ error: 'not_found' }, 404);

  // Catalog must contain the badge — no ad-hoc grants.
  const db = getDb(c.env);
  const exists = (await db.select({ id: badges.id }).from(badges).where(eq(badges.id, id)).limit(1))[0];
  if (!exists) return c.json({ error: 'unknown_badge' }, 404);

  const added = await grantBadge(c.env, actorId, target.id, id);
  return c.json({ ok: true, added });
});

adminRouter.delete('/users/:username/badges/:id', async (c) => {
  const actorId = requireUser(c);
  const username = sanitizeUsername(c.req.param('username'));
  const id = sanitizeBadgeId(c.req.param('id'));
  if (!username || !id) return c.json({ error: 'invalid_params' }, 400);
  const target = await userByUsername(c.env, username);
  if (!target) return c.json({ error: 'not_found' }, 404);

  const removed = await revokeBadge(c.env, actorId, target.id, id);
  return c.json({ ok: true, removed });
});

adminRouter.get('/audit', async (c) => {
  const db = getDb(c.env);
  const rows = await db
    .select({
      id: badgeAudit.id,
      actorId: badgeAudit.actorId,
      targetId: badgeAudit.targetId,
      badgeId: badgeAudit.badgeId,
      action: badgeAudit.action,
      createdAt: badgeAudit.createdAt,
    })
    .from(badgeAudit)
    .orderBy(desc(badgeAudit.createdAt))
    .limit(100);
  return c.json({ audit: rows });
});
