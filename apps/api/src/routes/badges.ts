/** Public read-only badge catalog so the frontend can render label/emoji. */
import { Hono } from 'hono';
import type { Env, Vars } from '../env';
import { getDb } from '../db/client';
import { badges } from '../db/schema';

export const badgesRouter = new Hono<{ Bindings: Env; Variables: Vars }>();

badgesRouter.get('/', async (c) => {
  const db = getDb(c.env);
  const rows = await db.select().from(badges).orderBy(badges.id);
  return c.json({ badges: rows });
});
