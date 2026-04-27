import { Hono } from 'hono';
import { and, eq, or, desc } from 'drizzle-orm';
import type { Env, Vars } from '../env';
import { getDb } from '../db/client';
import { friendships, users, profiles } from '../db/schema';
import { requireUser } from '../lib/auth';
import { sanitizeUsername } from '../lib/sanitize';
import { ulid } from '../lib/ids';
import { checkRateLimit } from '../lib/rateLimit';

export const friendsRouter = new Hono<{ Bindings: Env; Variables: Vars }>();

friendsRouter.get('/', async (c) => {
  const userId = requireUser(c);
  const db = getDb(c.env);

  // Accepted: friends list (project the OTHER user)
  const accepted = await db
    .select({
      friendshipId: friendships.id,
      requesterId: friendships.requesterId,
      addresseeId: friendships.addresseeId,
      createdAt: friendships.createdAt,
    })
    .from(friendships)
    .where(
      and(
        eq(friendships.state, 'accepted'),
        or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)),
      ),
    );

  const otherIds = accepted.map((f) =>
    f.requesterId === userId ? f.addresseeId : f.requesterId,
  );
  const friends = otherIds.length
    ? await db
        .select({
          id: users.id,
          username: users.username,
          displayName: users.displayName,
          avatarUrl: profiles.avatarUrl,
          status: profiles.status,
          statusText: profiles.statusText,
          mood: profiles.mood,
        })
        .from(users)
        .innerJoin(profiles, eq(profiles.userId, users.id))
        .where(or(...otherIds.map((id) => eq(users.id, id))))
    : [];

  // Hide invisible from peers' status display.
  const friendsView = friends.map((f) => ({
    ...f,
    status: f.status === 'invisible' ? 'offline' : f.status,
    statusText: f.status === 'invisible' ? null : f.statusText,
  }));

  // Pending received
  const incoming = await db
    .select({
      id: friendships.id,
      requesterId: friendships.requesterId,
      requesterUsername: users.username,
      requesterDisplayName: users.displayName,
      requesterAvatarUrl: profiles.avatarUrl,
      createdAt: friendships.createdAt,
    })
    .from(friendships)
    .innerJoin(users, eq(users.id, friendships.requesterId))
    .innerJoin(profiles, eq(profiles.userId, friendships.requesterId))
    .where(and(eq(friendships.addresseeId, userId), eq(friendships.state, 'pending')))
    .orderBy(desc(friendships.createdAt));

  // Pending sent
  const outgoing = await db
    .select({
      id: friendships.id,
      addresseeId: friendships.addresseeId,
      addresseeUsername: users.username,
      addresseeDisplayName: users.displayName,
      createdAt: friendships.createdAt,
    })
    .from(friendships)
    .innerJoin(users, eq(users.id, friendships.addresseeId))
    .where(and(eq(friendships.requesterId, userId), eq(friendships.state, 'pending')))
    .orderBy(desc(friendships.createdAt));

  return c.json({ friends: friendsView, incoming, outgoing });
});

friendsRouter.post('/request/:username', async (c) => {
  const userId = requireUser(c);
  const username = sanitizeUsername(c.req.param('username'));
  if (!username) return c.json({ error: 'invalid_username' }, 400);

  const rl = await checkRateLimit(c.env, userId, {
    scope: 'friend',
    windowSeconds: 3600,
    max: 20,
  });
  if (!rl.allowed) return c.json({ error: 'rate_limited' }, 429);

  const db = getDb(c.env);
  const target = (
    await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1)
  )[0];
  if (!target) return c.json({ error: 'not_found' }, 404);
  if (target.id === userId) return c.json({ error: 'cannot_friend_self' }, 400);

  // Check existing.
  const existing = (
    await db
      .select()
      .from(friendships)
      .where(
        or(
          and(eq(friendships.requesterId, userId), eq(friendships.addresseeId, target.id)),
          and(eq(friendships.requesterId, target.id), eq(friendships.addresseeId, userId)),
        ),
      )
      .limit(1)
  )[0];

  if (existing) {
    if (existing.state === 'accepted') return c.json({ ok: true, state: 'accepted' });
    if (existing.state === 'pending') {
      // If the other side already invited me, accept.
      if (existing.requesterId === target.id && existing.addresseeId === userId) {
        await db
          .update(friendships)
          .set({ state: 'accepted', updatedAt: Date.now() })
          .where(eq(friendships.id, existing.id));
        return c.json({ ok: true, state: 'accepted' });
      }
      return c.json({ ok: true, state: 'pending' });
    }
    if (existing.state === 'blocked') return c.json({ error: 'forbidden' }, 403);
  }

  const now = Date.now();
  await db.insert(friendships).values({
    id: ulid(),
    requesterId: userId,
    addresseeId: target.id,
    state: 'pending',
    createdAt: now,
    updatedAt: now,
  });
  return c.json({ ok: true, state: 'pending' });
});

friendsRouter.post('/accept/:id', async (c) => {
  const userId = requireUser(c);
  const id = c.req.param('id');
  const db = getDb(c.env);
  const f = (await db.select().from(friendships).where(eq(friendships.id, id)).limit(1))[0];
  if (!f) return c.json({ error: 'not_found' }, 404);
  if (f.addresseeId !== userId) return c.json({ error: 'forbidden' }, 403);
  if (f.state !== 'pending') return c.json({ error: 'invalid_state' }, 400);
  await db
    .update(friendships)
    .set({ state: 'accepted', updatedAt: Date.now() })
    .where(eq(friendships.id, id));
  return c.json({ ok: true });
});

friendsRouter.post('/reject/:id', async (c) => {
  const userId = requireUser(c);
  const id = c.req.param('id');
  const db = getDb(c.env);
  const f = (await db.select().from(friendships).where(eq(friendships.id, id)).limit(1))[0];
  if (!f) return c.json({ error: 'not_found' }, 404);
  if (f.addresseeId !== userId && f.requesterId !== userId) return c.json({ error: 'forbidden' }, 403);
  await db.delete(friendships).where(eq(friendships.id, id));
  return c.json({ ok: true });
});

friendsRouter.delete('/:username', async (c) => {
  const userId = requireUser(c);
  const username = sanitizeUsername(c.req.param('username'));
  if (!username) return c.json({ error: 'invalid_username' }, 400);
  const db = getDb(c.env);
  const target = (
    await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1)
  )[0];
  if (!target) return c.json({ error: 'not_found' }, 404);
  await db
    .delete(friendships)
    .where(
      or(
        and(eq(friendships.requesterId, userId), eq(friendships.addresseeId, target.id)),
        and(eq(friendships.requesterId, target.id), eq(friendships.addresseeId, userId)),
      ),
    );
  return c.json({ ok: true });
});
