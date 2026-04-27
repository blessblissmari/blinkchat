/**
 * Badge helpers.
 *
 * Source of truth for what each user owns is the JSON array in
 * `profiles.badges` (kept for backward compat). The `badges` table holds the
 * catalog (label / emoji / kind), and `badge_audit` records every grant/revoke.
 */
import { eq } from 'drizzle-orm';
import type { Env } from '../env';
import { getDb } from '../db/client';
import { profiles, badgeAudit } from '../db/schema';
import { ulid } from './ids';

export async function readUserBadges(env: Env, userId: string): Promise<string[]> {
  const db = getDb(env);
  const row = (
    await db.select({ badges: profiles.badges }).from(profiles).where(eq(profiles.userId, userId)).limit(1)
  )[0];
  if (!row) return [];
  try {
    const parsed = JSON.parse(row.badges) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

async function writeUserBadges(env: Env, userId: string, list: string[]): Promise<void> {
  const db = getDb(env);
  await db
    .update(profiles)
    .set({ badges: JSON.stringify(list), updatedAt: Date.now() })
    .where(eq(profiles.userId, userId));
}

async function logAudit(
  env: Env,
  actorId: string,
  targetId: string,
  badgeId: string,
  action: 'grant' | 'revoke',
): Promise<void> {
  const db = getDb(env);
  await db.insert(badgeAudit).values({
    id: ulid(),
    actorId,
    targetId,
    badgeId,
    action,
    createdAt: Date.now(),
  });
}

/** Grant a badge. Idempotent. Returns true if the badge was newly added. */
export async function grantBadge(
  env: Env,
  actorId: string,
  targetId: string,
  badgeId: string,
): Promise<boolean> {
  const current = await readUserBadges(env, targetId);
  if (current.includes(badgeId)) return false;
  await writeUserBadges(env, targetId, [...current, badgeId]);
  await logAudit(env, actorId, targetId, badgeId, 'grant');
  return true;
}

/** Revoke a badge. Idempotent. Returns true if the badge was actually removed. */
export async function revokeBadge(
  env: Env,
  actorId: string,
  targetId: string,
  badgeId: string,
): Promise<boolean> {
  const current = await readUserBadges(env, targetId);
  if (!current.includes(badgeId)) return false;
  await writeUserBadges(
    env,
    targetId,
    current.filter((b) => b !== badgeId),
  );
  await logAudit(env, actorId, targetId, badgeId, 'revoke');
  return true;
}
