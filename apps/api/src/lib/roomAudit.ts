import type { Env } from '../env';
import { getDb } from '../db/client';
import { roomAudit } from '../db/schema';
import { ulid } from './ids';

/**
 * Append-only moderator action log per room. Any moderation action
 * (settings change, mute, ban, role change, slowmode toggle, lockdown
 * toggle, message delete) should call this so owners can review who
 * did what and when.
 */
export async function logRoomAudit(
  env: Env,
  roomId: string,
  actorId: string,
  action: string,
  options: { targetId?: string | null; payload?: Record<string, unknown> | null } = {},
): Promise<void> {
  const db = getDb(env);
  await db.insert(roomAudit).values({
    id: ulid(),
    roomId,
    actorId,
    targetId: options.targetId ?? null,
    action,
    payload: options.payload ? JSON.stringify(options.payload) : null,
    createdAt: Date.now(),
  });
}
