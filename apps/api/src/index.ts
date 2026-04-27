/**
 * BlinkChat API entrypoint.
 *
 * Hono router for REST + WebSocket upgrade routing into Durable Objects.
 * Run locally with `wrangler dev`; deploy with `wrangler deploy`.
 */
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { eq, and } from 'drizzle-orm';
import type { Env, Vars } from './env';
import { authMiddleware, readSession } from './lib/auth';
import { authRouter } from './routes/auth';
import { usersRouter } from './routes/users';
import { friendsRouter } from './routes/friends';
import { dmsRouter, authorizeDmSend } from './routes/dms';
import { roomsRouter } from './routes/rooms';
import { uploadRouter } from './routes/upload';
import { reportsRouter } from './routes/reports';
import { pushRouter } from './routes/push';
import { adminRouter } from './routes/admin';
import { badgesRouter } from './routes/badges';
import { getDb } from './db/client';
import { users, profiles, rooms, roomMembers } from './db/schema';
import { sanitizeSlug, sanitizeUsername } from './lib/sanitize';
import { dmChannelId } from './lib/ids';

export { DMChannel } from './do/DMChannel';
export { Room } from './do/Room';

// strict: false — treat /api/foo and /api/foo/ as the same route. The
// frontend hits some endpoints with a trailing slash (e.g. /api/rooms/)
// and Hono's default strict matcher would 404 those.
const app = new Hono<{ Bindings: Env; Variables: Vars }>({ strict: false });

app.use('*', async (c, next) => {
  const allowed = (c.env.APP_ORIGIN || '*')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const handler = cors({
    origin: (origin) => {
      if (!origin) return null;
      if (allowed.includes('*') || allowed.includes(origin)) return origin;
      return null;
    },
    credentials: true,
    allowHeaders: ['Content-Type', 'X-BlinkChat-Client'],
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  return handler(c, next);
});

app.use('*', authMiddleware);

// Reject state-changing requests without our custom client header (lightweight CSRF mitigation).
app.use('*', async (c, next) => {
  const m = c.req.method;
  if (m === 'POST' || m === 'PATCH' || m === 'DELETE' || m === 'PUT') {
    const flag = c.req.header('X-BlinkChat-Client');
    // Allow upload endpoints to skip (browser may not allow setting custom headers on multipart? we use raw body — still OK).
    if (!flag && !c.req.path.startsWith('/api/upload')) {
      return c.json({ error: 'missing_client_header' }, 400);
    }
  }
  return next();
});

app.get('/health', (c) => c.json({ ok: true, name: 'blinkchat-api' }));

app.get('/config', (c) =>
  c.json({
    turnstileSiteKey: c.env.USE_TURNSTILE === '1' ? c.env.TURNSTILE_SITE_KEY : null,
    useTurnstile: c.env.USE_TURNSTILE === '1',
  }),
);

app.route('/api/auth', authRouter);
app.route('/api/users', usersRouter);
app.route('/api/friends', friendsRouter);
app.route('/api/dms', dmsRouter);
app.route('/api/rooms', roomsRouter);
app.route('/api/upload', uploadRouter);
app.route('/api/reports', reportsRouter);
app.route('/api/push', pushRouter);
app.route('/api/admin', adminRouter);
app.route('/api/badges', badgesRouter);

// Media proxy at /media/<R2-key>
app.get('/media/:key{.+}', async (c) => {
  const key = c.req.param('key');
  if (!key) return c.json({ error: 'invalid_key' }, 400);
  const obj = await c.env.R2.get(key);
  if (!obj) return c.json({ error: 'not_found' }, 404);
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('etag', obj.httpEtag);
  return new Response(obj.body, { headers });
});

// ----- WebSocket upgrades -----------------------------------------------

app.get('/ws/dm/:username', async (c) => {
  if (c.req.header('upgrade') !== 'websocket')
    return c.text('expected websocket', 400);

  const userId = await readSession(c.env, c);
  if (!userId) return c.text('unauthorized', 401);

  const buddyName = sanitizeUsername(c.req.param('username'));
  if (!buddyName) return c.text('invalid_username', 400);

  const auth = await authorizeDmSend(c.env, userId, buddyName);
  if ('error' in auth) return c.text(auth.error, 403);

  const db = getDb(c.env);
  const me = (
    await db.select({ username: users.username }).from(users).where(eq(users.id, userId)).limit(1)
  )[0];
  if (!me) return c.text('not_found', 404);

  const id = c.env.DM_CHANNEL.idFromName(auth.channelId);
  const stub = c.env.DM_CHANNEL.get(id);
  const url = new URL(c.req.url);
  const target = new URL('/ws', url);
  target.searchParams.set('userId', userId);
  target.searchParams.set('username', me.username);
  target.searchParams.set('channelId', auth.channelId);
  target.searchParams.set('buddyId', auth.buddyId);
  return stub.fetch(target.toString(), { headers: c.req.raw.headers });
});

app.get('/ws/room/:slug', async (c) => {
  if (c.req.header('upgrade') !== 'websocket')
    return c.text('expected websocket', 400);

  const userId = await readSession(c.env, c);
  if (!userId) return c.text('unauthorized', 401);

  const slug = sanitizeSlug(c.req.param('slug'));
  if (!slug) return c.text('invalid_slug', 400);

  const db = getDb(c.env);
  const room = (await db.select().from(rooms).where(eq(rooms.slug, slug)).limit(1))[0];
  if (!room) return c.text('not_found', 404);
  const member = (
    await db
      .select()
      .from(roomMembers)
      .where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.userId, userId)))
      .limit(1)
  )[0];
  if (!member || member.banned === 1) return c.text('forbidden', 403);

  const me = (
    await db.select({ username: users.username }).from(users).where(eq(users.id, userId)).limit(1)
  )[0];
  if (!me) return c.text('not_found', 404);

  const id = c.env.ROOM.idFromName(room.id);
  const stub = c.env.ROOM.get(id);
  const url = new URL(c.req.url);
  const target = new URL('/ws', url);
  target.searchParams.set('userId', userId);
  target.searchParams.set('username', me.username);
  target.searchParams.set('role', member.role);
  target.searchParams.set('roomId', room.id);
  return stub.fetch(target.toString(), { headers: c.req.raw.headers });
});

// Quiet for unmatched.
app.notFound((c) => c.json({ error: 'not_found' }, 404));
app.onError((err, c) => {
  if (err instanceof Response) return err;
  console.error('unhandled', err);
  return c.json({ error: 'server_error' }, 500);
});

export default app;
// Suppress unused profiles import warnings if any.
void profiles;
void dmChannelId;
