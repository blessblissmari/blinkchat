import { Hono, type Context } from 'hono';
import { and, eq, isNull, or, desc } from 'drizzle-orm';
import type { Env, Vars } from '../env';
import { getDb } from '../db/client';
import { users, profiles, blocks, guestbook } from '../db/schema';
import { requireUser } from '../lib/auth';
import { isStatus, isTheme, sanitizeText, sanitizeUsername } from '../lib/sanitize';
import { ulid } from '../lib/ids';
import { checkRateLimit } from '../lib/rateLimit';

export const usersRouter = new Hono<{ Bindings: Env; Variables: Vars }>();

type RouteCtx = Context<{ Bindings: Env; Variables: Vars }>;

interface PublicProfile {
  id: string;
  username: string;
  vanity: string | null;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  mood: string | null;
  status: string;
  statusText: string | null;
  theme: string;
  favGifs: string[];
  badges: string[];
}

const PROFILE_COLS = {
  id: users.id,
  username: users.username,
  vanity: profiles.vanity,
  displayName: users.displayName,
  avatarUrl: profiles.avatarUrl,
  bio: profiles.bio,
  mood: profiles.mood,
  status: profiles.status,
  statusText: profiles.statusText,
  theme: profiles.theme,
  favGifs: profiles.favGifs,
  badges: profiles.badges,
} as const;

function shapePublicProfile(r: {
  id: string;
  username: string;
  vanity: string | null;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  mood: string | null;
  status: string;
  statusText: string | null;
  theme: string;
  favGifs: string;
  badges: string;
}): PublicProfile {
  return {
    id: r.id,
    username: r.username,
    vanity: r.vanity,
    displayName: r.displayName,
    avatarUrl: r.avatarUrl,
    bio: r.bio,
    mood: r.mood,
    status: r.status,
    statusText: r.statusText,
    theme: r.theme,
    favGifs: JSON.parse(r.favGifs ?? '[]'),
    badges: JSON.parse(r.badges ?? '[]'),
  };
}

async function loadPublicProfile(c: RouteCtx, username: string): Promise<PublicProfile | null> {
  const db = getDb(c.env);
  const rows = await db
    .select(PROFILE_COLS)
    .from(users)
    .innerJoin(profiles, eq(profiles.userId, users.id))
    .where(eq(users.username, username))
    .limit(1);
  return rows[0] ? shapePublicProfile(rows[0]) : null;
}

async function loadProfileByVanity(c: RouteCtx, vanity: string): Promise<PublicProfile | null> {
  const db = getDb(c.env);
  const rows = await db
    .select(PROFILE_COLS)
    .from(users)
    .innerJoin(profiles, eq(profiles.userId, users.id))
    .where(eq(profiles.vanity, vanity))
    .limit(1);
  return rows[0] ? shapePublicProfile(rows[0]) : null;
}

function sanitizeVanity(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const v = input.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{2,19}$/.test(v)) return null;
  return v;
}

usersRouter.get('/by-username/:username', async (c) => {
  const username = sanitizeUsername(c.req.param('username'));
  if (!username) return c.json({ error: 'invalid_username' }, 400);
  const profile = await loadPublicProfile(c, username);
  if (!profile) return c.json({ error: 'not_found' }, 404);
  const viewer = c.get('userId');
  if (viewer !== profile.id && profile.status === 'invisible') {
    profile.status = 'offline';
    profile.statusText = null;
  }
  return c.json(profile);
});

usersRouter.get('/by-vanity/:vanity', async (c) => {
  const vanity = sanitizeVanity(c.req.param('vanity'));
  if (!vanity) return c.json({ error: 'invalid_vanity' }, 400);
  const profile = await loadProfileByVanity(c, vanity);
  if (!profile) return c.json({ error: 'not_found' }, 404);
  const viewer = c.get('userId');
  if (viewer !== profile.id && profile.status === 'invisible') {
    profile.status = 'offline';
    profile.statusText = null;
  }
  return c.json(profile);
});

usersRouter.patch('/me/profile', async (c) => {
  const userId = requireUser(c);
  const body = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: 'invalid_body' }, 400);

  const db = getDb(c.env);
  const updates: Record<string, unknown> = { updatedAt: Date.now() };

  if (typeof body.displayName === 'string') {
    const dn = sanitizeText(body.displayName, { maxLength: 30 });
    if (dn.length === 0) return c.json({ error: 'invalid_display_name' }, 400);
    await db.update(users).set({ displayName: dn }).where(eq(users.id, userId));
  }
  if (typeof body.bio === 'string') {
    updates.bio = sanitizeText(body.bio, { maxLength: 500, allowNewlines: true });
  }
  if (typeof body.mood === 'string') {
    updates.mood = sanitizeText(body.mood, { maxLength: 80 });
  }
  if (body.status !== undefined) {
    if (!isStatus(body.status)) return c.json({ error: 'invalid_status' }, 400);
    updates.status = body.status;
  }
  if (typeof body.statusText === 'string') {
    updates.statusText = sanitizeText(body.statusText, { maxLength: 80 });
  }
  if (body.theme !== undefined) {
    if (!isTheme(body.theme)) return c.json({ error: 'invalid_theme' }, 400);
    updates.theme = body.theme;
  }
  if (Array.isArray(body.favGifs)) {
    const cleaned = (body.favGifs as unknown[])
      .filter((s): s is string => typeof s === 'string')
      .slice(0, 3);
    updates.favGifs = JSON.stringify(cleaned);
  }
  if (typeof body.soundEnabled === 'boolean') {
    updates.soundEnabled = body.soundEnabled ? 1 : 0;
  }
  if (typeof body.avatarUrl === 'string') {
    if (body.avatarUrl.startsWith('/media/')) updates.avatarUrl = body.avatarUrl;
    else return c.json({ error: 'invalid_avatar_url' }, 400);
  }
  if (body.vanity !== undefined) {
    if (body.vanity === null || body.vanity === '') {
      updates.vanity = null;
    } else {
      const v = sanitizeVanity(body.vanity);
      if (!v) return c.json({ error: 'invalid_vanity' }, 400);
      // Plus-only: gated on the `plus` badge.
      const me = (
        await db
          .select({ badges: profiles.badges })
          .from(profiles)
          .where(eq(profiles.userId, userId))
          .limit(1)
      )[0];
      const ownedBadges = JSON.parse(me?.badges ?? '[]') as string[];
      if (!ownedBadges.includes('plus')) {
        return c.json({ error: 'plus_required' }, 403);
      }
      // Don't shadow another user's @username.
      const collision = (
        await db.select({ id: users.id }).from(users).where(eq(users.username, v)).limit(1)
      )[0];
      if (collision && collision.id !== userId) {
        return c.json({ error: 'vanity_taken' }, 409);
      }
      updates.vanity = v;
    }
  }

  try {
    await db.update(profiles).set(updates).where(eq(profiles.userId, userId));
  } catch (err) {
    // Unique-index collision on profiles.vanity surfaces here as a D1 error.
    const msg = err instanceof Error ? err.message : '';
    if (/UNIQUE/i.test(msg) && 'vanity' in updates) {
      return c.json({ error: 'vanity_taken' }, 409);
    }
    throw err;
  }
  return c.json({ ok: true });
});

usersRouter.post('/block/:username', async (c) => {
  const userId = requireUser(c);
  const username = sanitizeUsername(c.req.param('username'));
  if (!username) return c.json({ error: 'invalid_username' }, 400);

  const db = getDb(c.env);
  const target = (
    await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1)
  )[0];
  if (!target) return c.json({ error: 'not_found' }, 404);
  if (target.id === userId) return c.json({ error: 'cannot_block_self' }, 400);

  await db
    .insert(blocks)
    .values({ blockerId: userId, blockedId: target.id, createdAt: Date.now() })
    .onConflictDoNothing();
  return c.json({ ok: true });
});

usersRouter.delete('/block/:username', async (c) => {
  const userId = requireUser(c);
  const username = sanitizeUsername(c.req.param('username'));
  if (!username) return c.json({ error: 'invalid_username' }, 400);

  const db = getDb(c.env);
  const target = (
    await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1)
  )[0];
  if (!target) return c.json({ error: 'not_found' }, 404);

  await db
    .delete(blocks)
    .where(and(eq(blocks.blockerId, userId), eq(blocks.blockedId, target.id)));
  return c.json({ ok: true });
});

// Guestbook ---------------------------------------------------------------

usersRouter.get('/by-username/:username/guestbook', async (c) => {
  const username = sanitizeUsername(c.req.param('username'));
  if (!username) return c.json({ error: 'invalid_username' }, 400);
  const db = getDb(c.env);
  const target = (
    await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1)
  )[0];
  if (!target) return c.json({ error: 'not_found' }, 404);

  const rows = await db
    .select({
      id: guestbook.id,
      body: guestbook.body,
      createdAt: guestbook.createdAt,
      authorId: guestbook.authorId,
      authorUsername: users.username,
      authorDisplayName: users.displayName,
      authorAvatarUrl: profiles.avatarUrl,
    })
    .from(guestbook)
    .innerJoin(users, eq(users.id, guestbook.authorId))
    .innerJoin(profiles, eq(profiles.userId, guestbook.authorId))
    .where(and(eq(guestbook.profileUserId, target.id), isNull(guestbook.deletedAt)))
    .orderBy(desc(guestbook.createdAt))
    .limit(50);
  return c.json({ entries: rows });
});

usersRouter.post('/by-username/:username/guestbook', async (c) => {
  const userId = requireUser(c);
  const username = sanitizeUsername(c.req.param('username'));
  if (!username) return c.json({ error: 'invalid_username' }, 400);
  const body = await c.req.json().catch(() => null);
  const text = sanitizeText(body?.body, { maxLength: 280, allowNewlines: true });
  if (!text) return c.json({ error: 'empty' }, 400);

  const rl = await checkRateLimit(c.env, userId, {
    scope: 'guestbook',
    windowSeconds: 3600,
    max: 30,
  });
  if (!rl.allowed) return c.json({ error: 'rate_limited' }, 429);

  const db = getDb(c.env);
  const target = (
    await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1)
  )[0];
  if (!target) return c.json({ error: 'not_found' }, 404);

  const blocked = await db
    .select({ a: blocks.blockerId })
    .from(blocks)
    .where(
      or(
        and(eq(blocks.blockerId, target.id), eq(blocks.blockedId, userId)),
        and(eq(blocks.blockerId, userId), eq(blocks.blockedId, target.id)),
      ),
    )
    .limit(1);
  if (blocked.length > 0) return c.json({ error: 'forbidden' }, 403);

  const id = ulid();
  await db.insert(guestbook).values({
    id,
    profileUserId: target.id,
    authorId: userId,
    body: text,
    createdAt: Date.now(),
  });
  return c.json({ id });
});

usersRouter.delete('/guestbook/:id', async (c) => {
  const userId = requireUser(c);
  const id = c.req.param('id');
  const db = getDb(c.env);
  const entry = (await db.select().from(guestbook).where(eq(guestbook.id, id)).limit(1))[0];
  if (!entry) return c.json({ error: 'not_found' }, 404);
  // Only the profile owner or the author can delete.
  if (entry.profileUserId !== userId && entry.authorId !== userId)
    return c.json({ error: 'forbidden' }, 403);
  await db.update(guestbook).set({ deletedAt: Date.now() }).where(eq(guestbook.id, id));
  return c.json({ ok: true });
});
