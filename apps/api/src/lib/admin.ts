import { eq } from 'drizzle-orm';
import type { Env } from '../env';
import { getDb } from '../db/client';
import { users } from '../db/schema';

/**
 * Returns true when the given username appears in the comma-separated
 * `ADMIN_USERNAMES` env var. Used to gate moderation / admin endpoints.
 */
export function isAdminUsername(env: Env, username: string): boolean {
  const list = (env.ADMIN_USERNAMES ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(username.toLowerCase());
}

/** Resolve the current user's username and return whether they're an admin. */
export async function isAdminUser(env: Env, userId: string): Promise<boolean> {
  const db = getDb(env);
  const row = (
    await db.select({ username: users.username }).from(users).where(eq(users.id, userId)).limit(1)
  )[0];
  return !!row && isAdminUsername(env, row.username);
}
