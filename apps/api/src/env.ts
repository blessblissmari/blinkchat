/**
 * Cloudflare Worker bindings + vars for BlinkChat.
 *
 * Bindings (wrangler.toml):
 *   - DB: D1 database
 *   - KV: KV namespace for sessions, invites, rate limits
 *   - R2: R2 bucket for media
 *   - DM_CHANNEL: Durable Object namespace for 1:1 chat
 *   - ROOM: Durable Object namespace for rooms
 *
 * Vars / secrets:
 *   - APP_ORIGIN: allowed CORS origin for the web app
 *   - USE_TURNSTILE: "1" to enforce Turnstile, "0" to bypass (dev only)
 *   - TURNSTILE_SITE_KEY: public site key (var)
 *   - TURNSTILE_SECRET_KEY: secret (use `wrangler secret put`)
 *   - ADMIN_USERNAMES: comma-separated list of admin usernames
 */
export interface Env {
  DB: D1Database;
  KV: KVNamespace;
  R2: R2Bucket;
  DM_CHANNEL: DurableObjectNamespace;
  ROOM: DurableObjectNamespace;
  APP_ORIGIN: string;
  USE_TURNSTILE: string;
  TURNSTILE_SITE_KEY: string;
  TURNSTILE_SECRET_KEY?: string;
  ADMIN_USERNAMES: string;
  /** VAPID public key, raw 65-byte uncompressed P-256 in base64url. */
  VAPID_PUBLIC_KEY?: string;
  /** VAPID private JWK as a JSON string. */
  VAPID_PRIVATE_JWK?: string;
  /** mailto: or https: contact for VAPID `sub` claim. */
  VAPID_CONTACT?: string;
}

/** Hono `Variables` for typed `c.set/c.get`. */
export type Vars = {
  userId: string | null;
};
