import { Hono } from 'hono';
import { and, asc, desc, eq, isNull, lt, or } from 'drizzle-orm';
import type { Env, Vars } from '../env';
import { getDb } from '../db/client';
import { directMessages, blocks, friendships, users, messageReactions } from '../db/schema';
import { requireUser } from '../lib/auth';
import { sanitizeUsername, sanitizeText } from '../lib/sanitize';
import { sendToDm, sanitizeEmoji, summariseReactions } from '../lib/messageOps';
import { dmChannelId } from '../lib/ids';

export const dmsRouter = new Hono<{ Bindings: Env; Variables: Vars }>();

async function resolveBuddy(
  db: ReturnType<typeof getDb>,
  username: string,
): Promise<{ id: string } | null> {
  const r = (
    await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1)
  )[0];
  return r ?? null;
}

async function isFriendOrEither(
  db: ReturnType<typeof getDb>,
  a: string,
  b: string,
): Promise<boolean> {
  const f = await db
    .select({ state: friendships.state })
    .from(friendships)
    .where(
      and(
        eq(friendships.state, 'accepted'),
        or(
          and(eq(friendships.requesterId, a), eq(friendships.addresseeId, b)),
          and(eq(friendships.requesterId, b), eq(friendships.addresseeId, a)),
        ),
      ),
    )
    .limit(1);
  return f.length > 0;
}

dmsRouter.get('/with/:username/messages', async (c) => {
  const userId = requireUser(c);
  const username = sanitizeUsername(c.req.param('username'));
  if (!username) return c.json({ error: 'invalid_username' }, 400);

  const db = getDb(c.env);
  const buddy = await resolveBuddy(db, username);
  if (!buddy) return c.json({ error: 'not_found' }, 404);
  if (buddy.id === userId) return c.json({ error: 'self' }, 400);

  // Block check (either side blocked → forbid).
  const blocked = await db
    .select({ a: blocks.blockerId })
    .from(blocks)
    .where(
      or(
        and(eq(blocks.blockerId, userId), eq(blocks.blockedId, buddy.id)),
        and(eq(blocks.blockerId, buddy.id), eq(blocks.blockedId, userId)),
      ),
    )
    .limit(1);
  if (blocked.length > 0) return c.json({ error: 'forbidden' }, 403);

  const cid = dmChannelId(userId, buddy.id);
  const beforeRaw = c.req.query('before');
  const before = beforeRaw ? Number(beforeRaw) : Number.MAX_SAFE_INTEGER;

  const rows = await db
    .select({
      id: directMessages.id,
      senderId: directMessages.senderId,
      body: directMessages.body,
      kind: directMessages.kind,
      createdAt: directMessages.createdAt,
      editedAt: directMessages.editedAt,
    })
    .from(directMessages)
    .where(
      and(
        eq(directMessages.channelId, cid),
        isNull(directMessages.deletedAt),
        lt(directMessages.createdAt, before),
      ),
    )
    .orderBy(desc(directMessages.createdAt))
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
        .where(eq(messageReactions.scope, 'dm'))
    : [];
  const summary = summariseReactions(reactions, userId, ids);
  const enriched = messages.map((m) => ({ ...m, reactions: summary[m.id] ?? [] }));

  return c.json({ messages: enriched });
});

dmsRouter.get('/recent', async (c) => {
  const userId = requireUser(c);
  const db = getDb(c.env);
  // Last 20 distinct channels.
  const rows = await db
    .select({
      id: directMessages.id,
      channelId: directMessages.channelId,
      senderId: directMessages.senderId,
      recipientId: directMessages.recipientId,
      body: directMessages.body,
      kind: directMessages.kind,
      createdAt: directMessages.createdAt,
    })
    .from(directMessages)
    .where(or(eq(directMessages.senderId, userId), eq(directMessages.recipientId, userId)))
    .orderBy(desc(directMessages.createdAt))
    .limit(200);

  const seen = new Set<string>();
  const recent: typeof rows = [];
  for (const r of rows) {
    if (seen.has(r.channelId)) continue;
    seen.add(r.channelId);
    recent.push(r);
    if (recent.length >= 20) break;
  }
  return c.json({ recent });
});

dmsRouter.delete('/messages/:id', async (c) => {
  const userId = requireUser(c);
  const id = c.req.param('id');
  const db = getDb(c.env);
  const m = (await db.select().from(directMessages).where(eq(directMessages.id, id)).limit(1))[0];
  if (!m) return c.json({ error: 'not_found' }, 404);
  if (m.senderId !== userId) return c.json({ error: 'forbidden' }, 403);
  await db
    .update(directMessages)
    .set({ deletedAt: Date.now(), body: '' })
    .where(eq(directMessages.id, id));
  await sendToDm(c.env, m.channelId, { type: 'msg.delete', id });
  return c.json({ ok: true });
});

dmsRouter.patch('/messages/:id', async (c) => {
  const userId = requireUser(c);
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body.body !== 'string') return c.json({ error: 'invalid_body' }, 400);
  const db = getDb(c.env);
  const m = (await db.select().from(directMessages).where(eq(directMessages.id, id)).limit(1))[0];
  if (!m) return c.json({ error: 'not_found' }, 404);
  if (m.senderId !== userId) return c.json({ error: 'forbidden' }, 403);
  if (m.kind !== 'text') return c.json({ error: 'cannot_edit' }, 400);
  if (Date.now() - m.createdAt > 1000 * 60 * 15) return c.json({ error: 'edit_window_expired' }, 400);
  const next = sanitizeText(body.body, { maxLength: 2000, allowNewlines: true });
  if (!next) return c.json({ error: 'empty_body' }, 400);
  const editedAt = Date.now();
  await db
    .update(directMessages)
    .set({ body: next, editedAt })
    .where(eq(directMessages.id, id));
  await sendToDm(c.env, m.channelId, { type: 'msg.edit', id, body: next, editedAt });
  return c.json({ ok: true, body: next, editedAt });
});

dmsRouter.post('/messages/:id/react', async (c) => {
  const userId = requireUser(c);
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const emoji = sanitizeEmoji(body?.emoji);
  if (!emoji) return c.json({ error: 'invalid_emoji' }, 400);
  const db = getDb(c.env);
  const m = (await db.select().from(directMessages).where(eq(directMessages.id, id)).limit(1))[0];
  if (!m) return c.json({ error: 'not_found' }, 404);
  if (m.senderId !== userId && m.recipientId !== userId)
    return c.json({ error: 'forbidden' }, 403);

  // Toggle.
  const existing = await db
    .select()
    .from(messageReactions)
    .where(
      and(
        eq(messageReactions.scope, 'dm'),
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
          eq(messageReactions.scope, 'dm'),
          eq(messageReactions.messageId, id),
          eq(messageReactions.userId, userId),
          eq(messageReactions.emoji, emoji),
        ),
      );
    action = 'removed';
  } else {
    await db.insert(messageReactions).values({
      scope: 'dm',
      messageId: id,
      userId,
      emoji,
      createdAt: Date.now(),
    });
    action = 'added';
  }
  await sendToDm(c.env, m.channelId, {
    type: 'react',
    id,
    emoji,
    userId,
    action,
  });
  return c.json({ ok: true, action });
});

// Helper exported for the DO to hit when persisting messages.
export async function authorizeDmSend(
  env: Env,
  userId: string,
  buddyUsername: string,
): Promise<{ buddyId: string; channelId: string } | { error: string }> {
  const db = getDb(env);
  const buddy = await resolveBuddy(db, buddyUsername);
  if (!buddy) return { error: 'not_found' };
  if (buddy.id === userId) return { error: 'self' };

  const blocked = await db
    .select({ a: blocks.blockerId })
    .from(blocks)
    .where(
      or(
        and(eq(blocks.blockerId, userId), eq(blocks.blockedId, buddy.id)),
        and(eq(blocks.blockerId, buddy.id), eq(blocks.blockedId, userId)),
      ),
    )
    .limit(1);
  if (blocked.length > 0) return { error: 'forbidden' };

  // Optionally require friendship; for MVP we allow non-friends to DM, but only after first
  // friend request. For now, require friendship to reduce spam:
  const friend = await isFriendOrEither(db, userId, buddy.id);
  if (!friend) return { error: 'not_friends' };

  return { buddyId: buddy.id, channelId: dmChannelId(userId, buddy.id) };
}

// re-export sort imports used elsewhere
export { asc };
