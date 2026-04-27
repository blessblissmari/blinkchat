import { Hono } from 'hono';
import { and, asc, desc, eq, isNull, lt, count } from 'drizzle-orm';
import type { Env, Vars } from '../env';
import { getDb } from '../db/client';
import {
  rooms,
  roomMembers,
  roomMessages,
  roomWall,
  roomAudit,
  invites,
  users,
  profiles,
  messageReactions,
} from '../db/schema';
import { requireUser } from '../lib/auth';
import { isTheme, sanitizeSlug, sanitizeText } from '../lib/sanitize';
import { shortId, ulid } from '../lib/ids';
import { checkRateLimit } from '../lib/rateLimit';
import { verifyTurnstile } from '../lib/turnstile';
import { sanitizeEmoji, sendToRoom, summariseReactions } from '../lib/messageOps';
import { grantBadge } from '../lib/badges';
import { logRoomAudit } from '../lib/roomAudit';

export const roomsRouter = new Hono<{ Bindings: Env; Variables: Vars }>();

const FREE_ROOM_LIMIT = 3;

async function memberRole(
  db: ReturnType<typeof getDb>,
  roomId: string,
  userId: string,
): Promise<{ role: string; banned: number; mutedUntil: number | null } | null> {
  const r = (
    await db
      .select({ role: roomMembers.role, banned: roomMembers.banned, mutedUntil: roomMembers.mutedUntil })
      .from(roomMembers)
      .where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.userId, userId)))
      .limit(1)
  )[0];
  return r ?? null;
}

roomsRouter.get('/', async (c) => {
  const userId = requireUser(c);
  const db = getDb(c.env);

  const myRooms = await db
    .select({
      id: rooms.id,
      slug: rooms.slug,
      name: rooms.name,
      description: rooms.description,
      theme: rooms.theme,
      visibility: rooms.visibility,
      ownerId: rooms.ownerId,
      role: roomMembers.role,
      joinedAt: roomMembers.joinedAt,
    })
    .from(roomMembers)
    .innerJoin(rooms, eq(rooms.id, roomMembers.roomId))
    .where(and(eq(roomMembers.userId, userId), eq(roomMembers.banned, 0)))
    .orderBy(desc(roomMembers.joinedAt));
  return c.json({ rooms: myRooms });
});

roomsRouter.post('/', async (c) => {
  const userId = requireUser(c);
  const body = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: 'invalid_body' }, 400);

  const captchaOk = await verifyTurnstile(c.env, body.turnstileToken);
  if (!captchaOk) return c.json({ error: 'captcha_failed' }, 400);

  const name = sanitizeText(body.name, { maxLength: 40 });
  const slug = sanitizeSlug(body.slug ?? name.replaceAll(' ', '-').toLowerCase());
  const description = sanitizeText(body.description ?? '', { maxLength: 280, allowNewlines: true });
  const theme = isTheme(body.theme) ? body.theme : 'msn-classic';
  const visibility = body.visibility === 'hidden' ? 'hidden' : 'invite';
  if (!name) return c.json({ error: 'invalid_name' }, 400);
  if (!slug) return c.json({ error: 'invalid_slug' }, 400);

  const rl = await checkRateLimit(c.env, userId, {
    scope: 'room-create',
    windowSeconds: 3600,
    max: 3,
  });
  if (!rl.allowed) return c.json({ error: 'rate_limited' }, 429);

  const db = getDb(c.env);
  const owned = await db
    .select({ c: count() })
    .from(rooms)
    .where(eq(rooms.ownerId, userId));
  if ((owned[0]?.c ?? 0) >= FREE_ROOM_LIMIT) return c.json({ error: 'room_quota' }, 402);

  const exists = await db.select({ id: rooms.id }).from(rooms).where(eq(rooms.slug, slug)).limit(1);
  if (exists.length > 0) return c.json({ error: 'slug_taken' }, 409);

  const id = ulid();
  const now = Date.now();
  await db.insert(rooms).values({
    id,
    ownerId: userId,
    slug,
    name,
    description,
    theme,
    visibility,
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(roomMembers).values({
    roomId: id,
    userId,
    role: 'owner',
    joinedAt: now,
    banned: 0,
  });
  // Owning a room earns the `hostess` badge — auto-granted, no-op if already there.
  await grantBadge(c.env, userId, userId, 'hostess').catch(() => undefined);
  return c.json({ id, slug });
});

roomsRouter.get('/:slug', async (c) => {
  const userId = requireUser(c);
  const slug = sanitizeSlug(c.req.param('slug'));
  if (!slug) return c.json({ error: 'invalid_slug' }, 400);
  const db = getDb(c.env);
  const room = (await db.select().from(rooms).where(eq(rooms.slug, slug)).limit(1))[0];
  if (!room) return c.json({ error: 'not_found' }, 404);

  const role = await memberRole(db, room.id, userId);
  if (!role || role.banned === 1) return c.json({ error: 'forbidden' }, 403);

  // Members
  const members = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarUrl: profiles.avatarUrl,
      role: roomMembers.role,
      status: profiles.status,
      mutedUntil: roomMembers.mutedUntil,
    })
    .from(roomMembers)
    .innerJoin(users, eq(users.id, roomMembers.userId))
    .innerJoin(profiles, eq(profiles.userId, roomMembers.userId))
    .where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.banned, 0)))
    .orderBy(asc(roomMembers.joinedAt));

  return c.json({ room, members, viewerRole: role.role });
});

roomsRouter.patch('/:slug', async (c) => {
  const userId = requireUser(c);
  const slug = sanitizeSlug(c.req.param('slug'));
  if (!slug) return c.json({ error: 'invalid_slug' }, 400);
  const body = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: 'invalid_body' }, 400);

  const db = getDb(c.env);
  const room = (await db.select().from(rooms).where(eq(rooms.slug, slug)).limit(1))[0];
  if (!room) return c.json({ error: 'not_found' }, 404);
  const role = await memberRole(db, room.id, userId);
  if (!role || (role.role !== 'owner' && role.role !== 'mod'))
    return c.json({ error: 'forbidden' }, 403);

  const updates: Record<string, unknown> = { updatedAt: Date.now() };
  if (typeof body.name === 'string') {
    const n = sanitizeText(body.name, { maxLength: 40 });
    if (!n) return c.json({ error: 'invalid_name' }, 400);
    updates.name = n;
  }
  if (typeof body.description === 'string') {
    updates.description = sanitizeText(body.description, { maxLength: 280, allowNewlines: true });
  }
  if (body.theme !== undefined) {
    if (!isTheme(body.theme)) return c.json({ error: 'invalid_theme' }, 400);
    updates.theme = body.theme;
  }
  if (body.visibility) {
    updates.visibility = body.visibility === 'hidden' ? 'hidden' : 'invite';
  }
  if (body.slowmodeSeconds !== undefined) {
    const allowed = [0, 5, 10, 30, 60, 300, 900];
    const v = Number(body.slowmodeSeconds);
    if (!allowed.includes(v)) return c.json({ error: 'invalid_slowmode' }, 400);
    updates.slowmodeSeconds = v;
  }
  if (body.lockdown !== undefined) {
    updates.lockdown = body.lockdown ? 1 : 0;
  }
  await db.update(rooms).set(updates).where(eq(rooms.id, room.id));

  // Bump the room DO so it picks up the new slowmode/lockdown without
  // waiting for in-memory state to expire. Best-effort.
  if (updates.slowmodeSeconds !== undefined || updates.lockdown !== undefined) {
    try {
      const stub = c.env.ROOM.get(c.env.ROOM.idFromName(room.id));
      await stub.fetch('https://room/admin/refresh', { method: 'POST' });
    } catch {
      /* noop */
    }
  }

  await logRoomAudit(c.env, room.id, userId, 'room.update', {
    payload: Object.fromEntries(Object.entries(updates).filter(([k]) => k !== 'updatedAt')),
  });
  return c.json({ ok: true });
});

roomsRouter.get('/:slug/audit', async (c) => {
  const userId = requireUser(c);
  const slug = sanitizeSlug(c.req.param('slug'));
  if (!slug) return c.json({ error: 'invalid_slug' }, 400);
  const db = getDb(c.env);
  const room = (await db.select().from(rooms).where(eq(rooms.slug, slug)).limit(1))[0];
  if (!room) return c.json({ error: 'not_found' }, 404);
  const me = await memberRole(db, room.id, userId);
  if (!me || (me.role !== 'owner' && me.role !== 'mod'))
    return c.json({ error: 'forbidden' }, 403);
  const rows = await db
    .select({
      id: roomAudit.id,
      actorId: roomAudit.actorId,
      actorName: users.username,
      targetId: roomAudit.targetId,
      action: roomAudit.action,
      payload: roomAudit.payload,
      createdAt: roomAudit.createdAt,
    })
    .from(roomAudit)
    .leftJoin(users, eq(users.id, roomAudit.actorId))
    .where(eq(roomAudit.roomId, room.id))
    .orderBy(desc(roomAudit.createdAt))
    .limit(100);
  return c.json({ audit: rows });
});

// Messages -----------------------------------------------------------------

roomsRouter.get('/:slug/messages', async (c) => {
  const userId = requireUser(c);
  const slug = sanitizeSlug(c.req.param('slug'));
  if (!slug) return c.json({ error: 'invalid_slug' }, 400);
  const db = getDb(c.env);
  const room = (await db.select().from(rooms).where(eq(rooms.slug, slug)).limit(1))[0];
  if (!room) return c.json({ error: 'not_found' }, 404);
  const role = await memberRole(db, room.id, userId);
  if (!role || role.banned === 1) return c.json({ error: 'forbidden' }, 403);

  const beforeRaw = c.req.query('before');
  const before = beforeRaw ? Number(beforeRaw) : Number.MAX_SAFE_INTEGER;

  const rows = await db
    .select({
      id: roomMessages.id,
      senderId: roomMessages.senderId,
      body: roomMessages.body,
      kind: roomMessages.kind,
      createdAt: roomMessages.createdAt,
      editedAt: roomMessages.editedAt,
      senderUsername: users.username,
      senderDisplayName: users.displayName,
      senderAvatarUrl: profiles.avatarUrl,
    })
    .from(roomMessages)
    .innerJoin(users, eq(users.id, roomMessages.senderId))
    .innerJoin(profiles, eq(profiles.userId, roomMessages.senderId))
    .where(
      and(
        eq(roomMessages.roomId, room.id),
        isNull(roomMessages.deletedAt),
        lt(roomMessages.createdAt, before),
      ),
    )
    .orderBy(desc(roomMessages.createdAt))
    .limit(50);

  const messages = rows.slice().sort((a, b) => a.createdAt - b.createdAt);
  const ids = messages.map((m) => m.id);
  const reactions = ids.length
    ? await db
        .select({
          messageId: messageReactions.messageId,
          emoji: messageReactions.emoji,
          userId: messageReactions.userId,
        })
        .from(messageReactions)
        .where(eq(messageReactions.scope, 'room'))
    : [];
  const summary = summariseReactions(reactions, userId, ids);
  const enriched = messages.map((m) => ({ ...m, reactions: summary[m.id] ?? [] }));

  return c.json({ messages: enriched });
});

roomsRouter.delete('/:slug/messages/:id', async (c) => {
  const userId = requireUser(c);
  const slug = sanitizeSlug(c.req.param('slug'));
  const id = c.req.param('id');
  if (!slug) return c.json({ error: 'invalid_slug' }, 400);
  const db = getDb(c.env);
  const room = (await db.select().from(rooms).where(eq(rooms.slug, slug)).limit(1))[0];
  if (!room) return c.json({ error: 'not_found' }, 404);
  const role = await memberRole(db, room.id, userId);
  if (!role) return c.json({ error: 'forbidden' }, 403);
  const m = (await db.select().from(roomMessages).where(eq(roomMessages.id, id)).limit(1))[0];
  if (!m || m.roomId !== room.id) return c.json({ error: 'not_found' }, 404);
  if (m.senderId !== userId && role.role !== 'owner' && role.role !== 'mod')
    return c.json({ error: 'forbidden' }, 403);
  await db
    .update(roomMessages)
    .set({ deletedAt: Date.now(), body: '' })
    .where(eq(roomMessages.id, id));
  await sendToRoom(c.env, room.id, { type: 'msg.delete', id });
  if (m.senderId !== userId) {
    await logRoomAudit(c.env, room.id, userId, 'message.delete', {
      targetId: m.senderId,
      payload: { messageId: id },
    });
  }
  return c.json({ ok: true });
});

roomsRouter.patch('/:slug/messages/:id', async (c) => {
  const userId = requireUser(c);
  const slug = sanitizeSlug(c.req.param('slug'));
  const id = c.req.param('id');
  if (!slug) return c.json({ error: 'invalid_slug' }, 400);
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body.body !== 'string') return c.json({ error: 'invalid_body' }, 400);
  const db = getDb(c.env);
  const room = (await db.select().from(rooms).where(eq(rooms.slug, slug)).limit(1))[0];
  if (!room) return c.json({ error: 'not_found' }, 404);
  const role = await memberRole(db, room.id, userId);
  if (!role) return c.json({ error: 'forbidden' }, 403);
  const m = (await db.select().from(roomMessages).where(eq(roomMessages.id, id)).limit(1))[0];
  if (!m || m.roomId !== room.id) return c.json({ error: 'not_found' }, 404);
  if (m.senderId !== userId) return c.json({ error: 'forbidden' }, 403);
  if (m.kind !== 'text') return c.json({ error: 'cannot_edit' }, 400);
  if (Date.now() - m.createdAt > 1000 * 60 * 15)
    return c.json({ error: 'edit_window_expired' }, 400);
  const next = sanitizeText(body.body, { maxLength: 2000, allowNewlines: true });
  if (!next) return c.json({ error: 'empty_body' }, 400);
  const editedAt = Date.now();
  await db
    .update(roomMessages)
    .set({ body: next, editedAt })
    .where(eq(roomMessages.id, id));
  await sendToRoom(c.env, room.id, { type: 'msg.edit', id, body: next, editedAt });
  return c.json({ ok: true, body: next, editedAt });
});

roomsRouter.post('/:slug/messages/:id/react', async (c) => {
  const userId = requireUser(c);
  const slug = sanitizeSlug(c.req.param('slug'));
  const id = c.req.param('id');
  if (!slug) return c.json({ error: 'invalid_slug' }, 400);
  const body = await c.req.json().catch(() => null);
  const emoji = sanitizeEmoji(body?.emoji);
  if (!emoji) return c.json({ error: 'invalid_emoji' }, 400);
  const db = getDb(c.env);
  const room = (await db.select().from(rooms).where(eq(rooms.slug, slug)).limit(1))[0];
  if (!room) return c.json({ error: 'not_found' }, 404);
  const role = await memberRole(db, room.id, userId);
  if (!role || role.banned === 1) return c.json({ error: 'forbidden' }, 403);
  const m = (await db.select().from(roomMessages).where(eq(roomMessages.id, id)).limit(1))[0];
  if (!m || m.roomId !== room.id) return c.json({ error: 'not_found' }, 404);

  const existing = await db
    .select()
    .from(messageReactions)
    .where(
      and(
        eq(messageReactions.scope, 'room'),
        eq(messageReactions.messageId, id),
        eq(messageReactions.userId, userId),
        eq(messageReactions.emoji, emoji),
      ),
    )
    .limit(1);
  let action: 'added' | 'removed';
  if (existing.length > 0) {
    await db
      .delete(messageReactions)
      .where(
        and(
          eq(messageReactions.scope, 'room'),
          eq(messageReactions.messageId, id),
          eq(messageReactions.userId, userId),
          eq(messageReactions.emoji, emoji),
        ),
      );
    action = 'removed';
  } else {
    await db.insert(messageReactions).values({
      scope: 'room',
      messageId: id,
      userId,
      emoji,
      createdAt: Date.now(),
    });
    action = 'added';
  }
  await sendToRoom(c.env, room.id, { type: 'react', id, emoji, userId, action });
  return c.json({ ok: true, action });
});

// Invites & join -----------------------------------------------------------

roomsRouter.post('/:slug/invites', async (c) => {
  const userId = requireUser(c);
  const slug = sanitizeSlug(c.req.param('slug'));
  if (!slug) return c.json({ error: 'invalid_slug' }, 400);
  const db = getDb(c.env);
  const room = (await db.select().from(rooms).where(eq(rooms.slug, slug)).limit(1))[0];
  if (!room) return c.json({ error: 'not_found' }, 404);
  const role = await memberRole(db, room.id, userId);
  if (!role || (role.role !== 'owner' && role.role !== 'mod'))
    return c.json({ error: 'forbidden' }, 403);

  const code = shortId(10);
  const expiresAt = Date.now() + 1000 * 60 * 60 * 24 * 7;
  await db.insert(invites).values({
    code,
    roomId: room.id,
    createdBy: userId,
    usesLeft: 25,
    expiresAt,
  });
  // Mirror in KV for fast lookup at /join.
  await c.env.KV.put(`invite:${code}`, room.id, { expirationTtl: 60 * 60 * 24 * 7 });
  return c.json({ code, expiresAt });
});

roomsRouter.post('/join/:code', async (c) => {
  const userId = requireUser(c);
  const code = c.req.param('code').toLowerCase();
  const db = getDb(c.env);
  const inv = (await db.select().from(invites).where(eq(invites.code, code)).limit(1))[0];
  if (!inv) return c.json({ error: 'invalid_code' }, 404);
  if (inv.expiresAt && inv.expiresAt < Date.now()) return c.json({ error: 'expired' }, 410);
  if (inv.usesLeft <= 0) return c.json({ error: 'exhausted' }, 410);

  const room = (await db.select().from(rooms).where(eq(rooms.id, inv.roomId)).limit(1))[0];
  if (!room) return c.json({ error: 'not_found' }, 404);

  const existing = await memberRole(db, room.id, userId);
  if (existing?.banned === 1) return c.json({ error: 'banned' }, 403);
  if (!existing) {
    if (room.lockdown === 1) return c.json({ error: 'lockdown' }, 423);
    // Anti-raid: cap new joins through invite codes to a moving window.
    const rl = await checkRateLimit(c.env, room.id, {
      scope: 'room-join',
      windowSeconds: 600,
      max: 30,
    });
    if (!rl.allowed) return c.json({ error: 'raid_throttled' }, 429);
    await db.insert(roomMembers).values({
      roomId: room.id,
      userId,
      role: 'member',
      joinedAt: Date.now(),
      banned: 0,
    });
    await logRoomAudit(c.env, room.id, userId, 'member.join', {
      payload: { code },
    });
  }
  await db.update(invites).set({ usesLeft: inv.usesLeft - 1 }).where(eq(invites.code, code));
  if (inv.usesLeft - 1 <= 0) await c.env.KV.delete(`invite:${code}`);
  return c.json({ ok: true, slug: room.slug });
});

// Moderation ---------------------------------------------------------------

roomsRouter.post('/:slug/members/:username/role', async (c) => {
  const userId = requireUser(c);
  const slug = sanitizeSlug(c.req.param('slug'));
  if (!slug) return c.json({ error: 'invalid_slug' }, 400);
  const body = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: 'invalid_body' }, 400);
  const newRole = body.role;
  if (newRole !== 'mod' && newRole !== 'member') return c.json({ error: 'invalid_role' }, 400);

  const db = getDb(c.env);
  const room = (await db.select().from(rooms).where(eq(rooms.slug, slug)).limit(1))[0];
  if (!room) return c.json({ error: 'not_found' }, 404);
  const me = await memberRole(db, room.id, userId);
  if (!me || me.role !== 'owner') return c.json({ error: 'forbidden' }, 403);

  const target = (
    await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, c.req.param('username')))
      .limit(1)
  )[0];
  if (!target) return c.json({ error: 'not_found' }, 404);

  await db
    .update(roomMembers)
    .set({ role: newRole })
    .where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.userId, target.id)));
  await logRoomAudit(c.env, room.id, userId, 'member.role', {
    targetId: target.id,
    payload: { role: newRole },
  });
  return c.json({ ok: true });
});

roomsRouter.post('/:slug/members/:username/mute', async (c) => {
  const userId = requireUser(c);
  const slug = sanitizeSlug(c.req.param('slug'));
  if (!slug) return c.json({ error: 'invalid_slug' }, 400);
  const body = await c.req.json().catch(() => null);
  const minutes = Math.max(1, Math.min(60 * 24, Number(body?.minutes ?? 10)));
  const db = getDb(c.env);
  const room = (await db.select().from(rooms).where(eq(rooms.slug, slug)).limit(1))[0];
  if (!room) return c.json({ error: 'not_found' }, 404);
  const me = await memberRole(db, room.id, userId);
  if (!me || (me.role !== 'owner' && me.role !== 'mod'))
    return c.json({ error: 'forbidden' }, 403);
  const target = (
    await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, c.req.param('username')))
      .limit(1)
  )[0];
  if (!target) return c.json({ error: 'not_found' }, 404);
  const until = Date.now() + minutes * 60_000;
  await db
    .update(roomMembers)
    .set({ mutedUntil: until })
    .where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.userId, target.id)));
  await logRoomAudit(c.env, room.id, userId, 'member.mute', {
    targetId: target.id,
    payload: { minutes, until },
  });
  return c.json({ ok: true, until });
});

roomsRouter.post('/:slug/members/:username/ban', async (c) => {
  const userId = requireUser(c);
  const slug = sanitizeSlug(c.req.param('slug'));
  if (!slug) return c.json({ error: 'invalid_slug' }, 400);
  const db = getDb(c.env);
  const room = (await db.select().from(rooms).where(eq(rooms.slug, slug)).limit(1))[0];
  if (!room) return c.json({ error: 'not_found' }, 404);
  const me = await memberRole(db, room.id, userId);
  if (!me || (me.role !== 'owner' && me.role !== 'mod'))
    return c.json({ error: 'forbidden' }, 403);
  const target = (
    await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, c.req.param('username')))
      .limit(1)
  )[0];
  if (!target) return c.json({ error: 'not_found' }, 404);
  if (target.id === room.ownerId) return c.json({ error: 'cannot_ban_owner' }, 400);
  await db
    .update(roomMembers)
    .set({ banned: 1 })
    .where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.userId, target.id)));
  await logRoomAudit(c.env, room.id, userId, 'member.ban', { targetId: target.id });
  return c.json({ ok: true });
});

// Wall ---------------------------------------------------------------------

roomsRouter.get('/:slug/wall', async (c) => {
  const userId = requireUser(c);
  const slug = sanitizeSlug(c.req.param('slug'));
  if (!slug) return c.json({ error: 'invalid_slug' }, 400);
  const db = getDb(c.env);
  const room = (await db.select().from(rooms).where(eq(rooms.slug, slug)).limit(1))[0];
  if (!room) return c.json({ error: 'not_found' }, 404);
  const role = await memberRole(db, room.id, userId);
  if (!role) return c.json({ error: 'forbidden' }, 403);

  const items = await db
    .select({
      id: roomWall.id,
      kind: roomWall.kind,
      content: roomWall.content,
      createdAt: roomWall.createdAt,
      authorId: roomWall.authorId,
      authorUsername: users.username,
      authorDisplayName: users.displayName,
    })
    .from(roomWall)
    .innerJoin(users, eq(users.id, roomWall.authorId))
    .where(eq(roomWall.roomId, room.id))
    .orderBy(desc(roomWall.createdAt))
    .limit(50);
  return c.json({ items });
});

roomsRouter.post('/:slug/wall', async (c) => {
  const userId = requireUser(c);
  const slug = sanitizeSlug(c.req.param('slug'));
  if (!slug) return c.json({ error: 'invalid_slug' }, 400);
  const body = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: 'invalid_body' }, 400);

  const kind = body.kind === 'gif' ? 'gif' : 'note';
  const content =
    kind === 'gif'
      ? typeof body.content === 'string' && body.content.startsWith('/media/')
        ? body.content
        : null
      : sanitizeText(body.content, { maxLength: 280, allowNewlines: true });
  if (!content) return c.json({ error: 'invalid_content' }, 400);

  const db = getDb(c.env);
  const room = (await db.select().from(rooms).where(eq(rooms.slug, slug)).limit(1))[0];
  if (!room) return c.json({ error: 'not_found' }, 404);
  const role = await memberRole(db, room.id, userId);
  if (!role) return c.json({ error: 'forbidden' }, 403);

  const id = ulid();
  await db.insert(roomWall).values({
    id,
    roomId: room.id,
    authorId: userId,
    kind,
    content,
    createdAt: Date.now(),
  });
  return c.json({ id });
});
