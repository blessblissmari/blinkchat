/**
 * Durable Object: a single room.
 *
 * One DO per room (`idFromName(roomId)`). Members open WS via
 *   GET /ws/room/:slug  →  Worker resolves room + checks membership →
 *   forwards to DO with userId/username/role/roomId in the URL.
 *
 * Events:
 *   { type: 'msg' | 'typing' | 'presence' | 'wall' }
 */
import { drizzle } from 'drizzle-orm/d1';
import { eq, and } from 'drizzle-orm';
import * as schema from '../db/schema';
import type { Env } from '../env';
import { ulid } from '../lib/ids';
import { sanitizeText } from '../lib/sanitize';
import { dispatchPushToUser } from '../lib/push';

interface ClientInfo {
  userId: string;
  username: string;
  role: string;
  ws: WebSocket;
}

export class Room implements DurableObject {
  private clients = new Set<ClientInfo>();
  private roomId: string | null = null;
  // Cached slowmode_seconds — refreshed lazily and on /admin/refresh.
  private slowmodeSeconds = 0;
  private slowmodeLoadedAt = 0;
  // Per-user last successful message timestamp for slowmode enforcement.
  private lastMsgAt = new Map<string, number>();

  constructor(
    private state: DurableObjectState,
    private env: Env,
  ) {}

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/broadcast' && req.method === 'POST') {
      const payload = (await req.json().catch(() => null)) as unknown;
      if (payload) this.broadcast(payload);
      return new Response('ok');
    }
    if (url.pathname === '/admin/refresh' && req.method === 'POST') {
      // Force-reload slowmode from D1 next time it's needed.
      this.slowmodeLoadedAt = 0;
      return new Response('ok');
    }
    if (url.pathname !== '/ws') return new Response('not found', { status: 404 });
    if (req.headers.get('upgrade') !== 'websocket')
      return new Response('expected websocket', { status: 400 });

    const userId = url.searchParams.get('userId');
    const username = url.searchParams.get('username');
    const role = url.searchParams.get('role') ?? 'member';
    const roomId = url.searchParams.get('roomId');
    if (!userId || !username || !roomId)
      return new Response('missing params', { status: 400 });
    this.roomId = roomId;

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    const info: ClientInfo = { userId, username, role, ws: server };
    this.clients.add(info);
    this.broadcast({
      type: 'presence',
      members: [...new Set([...this.clients].map((c) => c.userId))],
    });

    server.addEventListener('message', (ev: MessageEvent) => {
      this.handleMessage(info, ev.data).catch((err) => {
        console.error('room message handler', err);
        try {
          server.send(JSON.stringify({ type: 'error', error: 'server_error' }));
        } catch {
          /* noop */
        }
      });
    });
    server.addEventListener('close', () => {
      this.clients.delete(info);
      this.broadcast({
        type: 'presence',
        members: [...new Set([...this.clients].map((c) => c.userId))],
      });
    });
    server.addEventListener('error', () => {
      this.clients.delete(info);
    });

    return new Response(null, { status: 101, webSocket: client });
  }

  private async handleMessage(from: ClientInfo, raw: unknown): Promise<void> {
    if (typeof raw !== 'string') return;
    let msg: { type?: string; body?: string; kind?: string };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string' || !this.roomId) return;

    if (msg.type === 'typing') {
      this.broadcastExcept(from.userId, {
        type: 'typing',
        userId: from.userId,
        username: from.username,
      });
      return;
    }
    if (msg.type === 'msg') {
      const kind = msg.kind === 'gif' ? 'gif' : 'text';
      const body =
        kind === 'gif'
          ? typeof msg.body === 'string' && msg.body.startsWith('/media/')
            ? msg.body
            : ''
          : sanitizeText(msg.body, { maxLength: 2000, allowNewlines: true });
      if (!body) return;

      // Check mute.
      const db = drizzle(this.env.DB, { schema });
      const member = (
        await db
          .select({ mutedUntil: schema.roomMembers.mutedUntil, banned: schema.roomMembers.banned })
          .from(schema.roomMembers)
          .where(
            and(
              eq(schema.roomMembers.roomId, this.roomId),
              eq(schema.roomMembers.userId, from.userId),
            ),
          )
          .limit(1)
      )[0];
      if (!member || member.banned === 1) return;
      if (member.mutedUntil && member.mutedUntil > Date.now()) {
        try {
          from.ws.send(JSON.stringify({ type: 'error', error: 'muted', until: member.mutedUntil }));
        } catch {
          /* noop */
        }
        return;
      }

      // Slowmode: owners and mods bypass; everyone else must wait
      // `slowmodeSeconds` between successful messages.
      const slowmode = await this.getSlowmodeSeconds(db);
      if (slowmode > 0 && from.role !== 'owner' && from.role !== 'mod') {
        const last = this.lastMsgAt.get(from.userId) ?? 0;
        const elapsed = Date.now() - last;
        const waitMs = slowmode * 1000 - elapsed;
        if (waitMs > 0) {
          try {
            from.ws.send(
              JSON.stringify({
                type: 'error',
                error: 'slowmode',
                retryInMs: waitMs,
                slowmodeSeconds: slowmode,
              }),
            );
          } catch {
            /* noop */
          }
          return;
        }
      }

      const id = ulid();
      const createdAt = Date.now();
      this.lastMsgAt.set(from.userId, createdAt);
      await db.insert(schema.roomMessages).values({
        id,
        roomId: this.roomId,
        senderId: from.userId,
        body,
        kind,
        createdAt,
      });
      this.broadcast({
        type: 'msg',
        id,
        senderId: from.userId,
        senderUsername: from.username,
        body,
        kind,
        createdAt,
      });
      this.maybePushRoom(from, kind, body).catch((err) => {
        console.error('maybePushRoom', err);
      });
    }
  }

  private async maybePushRoom(from: ClientInfo, kind: string, body: string): Promise<void> {
    if (!this.roomId) return;
    const onlineIds = new Set([...this.clients].map((c) => c.userId));
    const db = drizzle(this.env.DB, { schema });
    const room = (
      await db.select({ name: schema.rooms.name, slug: schema.rooms.slug })
        .from(schema.rooms)
        .where(eq(schema.rooms.id, this.roomId))
        .limit(1)
    )[0];
    if (!room) return;
    const members = await db
      .select({ userId: schema.roomMembers.userId, banned: schema.roomMembers.banned })
      .from(schema.roomMembers)
      .where(eq(schema.roomMembers.roomId, this.roomId));
    const preview =
      kind === 'gif'
        ? '🎞 gif'
        : body.length > 120
          ? body.slice(0, 117) + '…'
          : body;
    const title = `${room.name} · ${from.username}`;
    for (const m of members) {
      if (m.banned === 1) continue;
      if (m.userId === from.userId) continue;
      if (onlineIds.has(m.userId)) continue;
      dispatchPushToUser(this.env, null, m.userId, {
        title,
        body: preview,
        icon: '/icon.svg',
        tag: `room:${this.roomId}`,
        url: `/room/${room.slug}`,
        data: { kind: 'room', slug: room.slug },
      });
    }
  }

  /** Read slowmode_seconds from the room row, cached for 60s. */
  private async getSlowmodeSeconds(
    db: ReturnType<typeof drizzle<typeof schema>>,
  ): Promise<number> {
    if (!this.roomId) return 0;
    if (this.slowmodeLoadedAt && Date.now() - this.slowmodeLoadedAt < 60_000) {
      return this.slowmodeSeconds;
    }
    const row = (
      await db
        .select({ s: schema.rooms.slowmodeSeconds })
        .from(schema.rooms)
        .where(eq(schema.rooms.id, this.roomId))
        .limit(1)
    )[0];
    this.slowmodeSeconds = row?.s ?? 0;
    this.slowmodeLoadedAt = Date.now();
    return this.slowmodeSeconds;
  }

  private broadcast(payload: unknown): void {
    const json = JSON.stringify(payload);
    for (const c of this.clients) {
      try {
        c.ws.send(json);
      } catch {
        /* drop */
      }
    }
  }

  private broadcastExcept(userId: string, payload: unknown): void {
    const json = JSON.stringify(payload);
    for (const c of this.clients) {
      if (c.userId === userId) continue;
      try {
        c.ws.send(json);
      } catch {
        /* drop */
      }
    }
  }
}
