/**
 * Durable Object: 1:1 DM channel.
 *
 * Each DO instance corresponds to a canonical channelId built from sorted
 * user ids ("u1:u2"). Clients open a WebSocket via:
 *   GET /ws/dm/:buddyUsername  →  routed by Worker → DO `idFromName(channelId)`
 *
 * The DO keeps an in-memory `Map<userId, Set<WebSocket>>` and broadcasts JSON
 * events: { type: 'msg' | 'typing' | 'nudge' | 'presence' | 'read' }.
 *
 * Persistence: the DO appends each text/gif message to D1 via the Worker-
 * shared `getDb`. Nudges/typing are ephemeral.
 */
import { drizzle } from 'drizzle-orm/d1';
import * as schema from '../db/schema';
import type { Env } from '../env';
import { ulid } from '../lib/ids';
import { sanitizeText } from '../lib/sanitize';
import { dispatchPushToUser } from '../lib/push';

interface ClientInfo {
  userId: string;
  username: string;
  ws: WebSocket;
}

export class DMChannel implements DurableObject {
  private clients = new Set<ClientInfo>();
  private channelId: string | null = null;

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

    if (url.pathname === '/ws') {
      if (req.headers.get('upgrade') !== 'websocket')
        return new Response('expected websocket', { status: 400 });

      const userId = url.searchParams.get('userId');
      const username = url.searchParams.get('username');
      const channelId = url.searchParams.get('channelId');
      const buddyId = url.searchParams.get('buddyId');
      if (!userId || !username || !channelId || !buddyId)
        return new Response('missing params', { status: 400 });

      this.channelId = channelId;

      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      server.accept();

      const info: ClientInfo = { userId, username, ws: server };
      this.clients.add(info);
      this.broadcast({ type: 'presence', userId, online: true });

      server.addEventListener('message', (ev: MessageEvent) => {
        this.handleMessage(info, buddyId, ev.data).catch((err) => {
          console.error('dm message handler', err);
          try {
            server.send(JSON.stringify({ type: 'error', error: 'server_error' }));
          } catch {
            /* noop */
          }
        });
      });
      server.addEventListener('close', () => {
        this.clients.delete(info);
        // Only emit offline if no other tabs for this user.
        if (![...this.clients].some((c) => c.userId === userId)) {
          this.broadcast({ type: 'presence', userId, online: false });
        }
      });
      server.addEventListener('error', () => {
        this.clients.delete(info);
      });

      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('not found', { status: 404 });
  }

  private async handleMessage(from: ClientInfo, buddyId: string, raw: unknown): Promise<void> {
    if (typeof raw !== 'string') return;
    let msg: { type?: string; body?: string; kind?: string };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case 'typing':
        this.broadcastExcept(from.userId, {
          type: 'typing',
          userId: from.userId,
          username: from.username,
        });
        return;
      case 'nudge': {
        // Persist as a "nudge" message so the recipient sees it offline too.
        const id = await this.persist(from.userId, buddyId, '', 'nudge');
        this.broadcast({ type: 'msg', id, senderId: from.userId, body: '', kind: 'nudge', createdAt: Date.now() });
        this.maybePush(from, buddyId, 'nudge', '');
        return;
      }
      case 'wink': {
        const ALLOWED = new Set(['heart', 'kiss', 'wave', 'star', 'sparkle', 'hug']);
        const name = typeof (msg as { name?: unknown }).name === 'string'
          ? (msg as { name: string }).name
          : '';
        if (!ALLOWED.has(name)) return;
        const id = await this.persist(from.userId, buddyId, name, 'wink');
        this.broadcast({
          type: 'msg',
          id,
          senderId: from.userId,
          body: name,
          kind: 'wink',
          createdAt: Date.now(),
        });
        this.maybePush(from, buddyId, 'wink', name);
        return;
      }
      case 'msg': {
        const kind = msg.kind === 'gif' ? 'gif' : 'text';
        const body =
          kind === 'gif'
            ? typeof msg.body === 'string' && msg.body.startsWith('/media/')
              ? msg.body
              : ''
            : sanitizeText(msg.body, { maxLength: 2000, allowNewlines: true });
        if (!body) return;
        const id = await this.persist(from.userId, buddyId, body, kind);
        this.broadcast({
          type: 'msg',
          id,
          senderId: from.userId,
          body,
          kind,
          createdAt: Date.now(),
        });
        this.maybePush(from, buddyId, kind, body);
        return;
      }
      default:
        return;
    }
  }

  private async persist(
    senderId: string,
    recipientId: string,
    body: string,
    kind: string,
  ): Promise<string> {
    const id = ulid();
    if (!this.channelId) this.channelId = [senderId, recipientId].sort().join(':');
    const db = drizzle(this.env.DB, { schema });
    await db.insert(schema.directMessages).values({
      id,
      channelId: this.channelId,
      senderId,
      recipientId,
      body,
      kind,
      createdAt: Date.now(),
    });
    return id;
  }

  private maybePush(from: ClientInfo, buddyId: string, kind: string, body: string): void {
    // If the recipient has any open WS in this DO, no push needed.
    if ([...this.clients].some((c) => c.userId === buddyId)) return;
    const title = `Братик · ${from.username}`;
    let preview: string;
    switch (kind) {
      case 'nudge':
        preview = '👋 nudge!';
        break;
      case 'wink':
        preview = `wink: ${body}`;
        break;
      case 'gif':
        preview = '🎞 gif';
        break;
      default:
        preview = body.length > 120 ? body.slice(0, 117) + '…' : body;
    }
    dispatchPushToUser(this.env, null, buddyId, {
      title,
      body: preview,
      icon: '/icon.svg',
      tag: `dm:${from.userId}`,
      url: `/dm/${from.username}`,
      data: { kind: 'dm', from: from.username },
    });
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
