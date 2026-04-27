/**
 * Helpers shared by REST routes for editing messages and toggling reactions.
 *
 * - `sanitizeEmoji` whitelists a small set of single-grapheme emojis so we
 *   never store anything weird in the reactions table.
 * - `summariseReactions` groups raw rows into per-message arrays of
 *   `{ emoji, count, mine }`.
 * - `sendToDm` / `sendToRoom` post a JSON event to the matching Durable
 *   Object's internal `/broadcast` endpoint so connected websockets see the
 *   event in real time. Failures are swallowed (the client will still see
 *   the change on next fetch).
 */
import type { Env } from '../env';

export const ALLOWED_REACTIONS = [
  '❤️',
  '✨',
  '😂',
  '😮',
  '😢',
  '👍',
  '🌷',
  '🔥',
] as const;

export type AllowedReaction = (typeof ALLOWED_REACTIONS)[number];

export function sanitizeEmoji(input: unknown): AllowedReaction | null {
  if (typeof input !== 'string') return null;
  return (ALLOWED_REACTIONS as readonly string[]).includes(input)
    ? (input as AllowedReaction)
    : null;
}

export interface ReactionRow {
  messageId: string;
  emoji: string;
  userId: string;
}

export interface ReactionSummary {
  emoji: string;
  count: number;
  mine: boolean;
}

export function summariseReactions(
  rows: ReactionRow[],
  viewerId: string,
  ids: string[],
): Record<string, ReactionSummary[]> {
  const wanted = new Set(ids);
  const byMsg: Record<string, Map<string, { count: number; mine: boolean }>> = {};
  for (const r of rows) {
    if (!wanted.has(r.messageId)) continue;
    const m = (byMsg[r.messageId] ??= new Map());
    const e = m.get(r.emoji) ?? { count: 0, mine: false };
    e.count += 1;
    if (r.userId === viewerId) e.mine = true;
    m.set(r.emoji, e);
  }
  const out: Record<string, ReactionSummary[]> = {};
  for (const [id, m] of Object.entries(byMsg)) {
    out[id] = [...m.entries()].map(([emoji, v]) => ({ emoji, count: v.count, mine: v.mine }));
  }
  return out;
}

async function broadcastTo(
  ns: DurableObjectNamespace,
  name: string,
  payload: unknown,
): Promise<void> {
  try {
    const id = ns.idFromName(name);
    const stub = ns.get(id);
    await stub.fetch('https://do/broadcast', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.warn('broadcast failed', err);
  }
}

export function sendToDm(env: Env, channelId: string, payload: unknown): Promise<void> {
  return broadcastTo(env.DM_CHANNEL, channelId, payload);
}

export function sendToRoom(env: Env, roomId: string, payload: unknown): Promise<void> {
  return broadcastTo(env.ROOM, roomId, payload);
}
