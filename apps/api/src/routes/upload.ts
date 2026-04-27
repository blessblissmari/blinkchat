import { Hono } from 'hono';
import type { Env, Vars } from '../env';
import { requireUser } from '../lib/auth';
import { ulid } from '../lib/ids';
import { checkRateLimit } from '../lib/rateLimit';

export const uploadRouter = new Hono<{ Bindings: Env; Variables: Vars }>();

const MAX_AVATAR_BYTES = 512 * 1024;
const MAX_GIF_BYTES = 4 * 1024 * 1024;

const ALLOWED_AVATAR = new Set(['image/png', 'image/jpeg', 'image/webp']);
const ALLOWED_GIF = new Set(['image/gif', 'image/webp']);

interface UploadKindCfg {
  prefix: string;
  maxBytes: number;
  allowed: Set<string>;
}

const KIND_CFG: Record<string, UploadKindCfg> = {
  avatar: { prefix: 'avatars', maxBytes: MAX_AVATAR_BYTES, allowed: ALLOWED_AVATAR },
  gif: { prefix: 'gifs', maxBytes: MAX_GIF_BYTES, allowed: ALLOWED_GIF },
};

uploadRouter.post('/:kind', async (c) => {
  const userId = requireUser(c);
  const kind = c.req.param('kind');
  const cfg = KIND_CFG[kind];
  if (!cfg) return c.json({ error: 'invalid_kind' }, 400);

  const rl = await checkRateLimit(c.env, userId, {
    scope: `upload-${kind}`,
    windowSeconds: 60,
    max: 10,
  });
  if (!rl.allowed) return c.json({ error: 'rate_limited' }, 429);

  const ct = c.req.header('content-type') ?? '';
  if (!cfg.allowed.has(ct)) return c.json({ error: 'invalid_mime' }, 415);

  const lenHeader = c.req.header('content-length');
  if (lenHeader) {
    const len = Number(lenHeader);
    if (Number.isFinite(len) && len > cfg.maxBytes) return c.json({ error: 'too_large' }, 413);
  }

  const buf = await c.req.arrayBuffer();
  if (buf.byteLength > cfg.maxBytes) return c.json({ error: 'too_large' }, 413);

  // Magic byte sanity check. Defense in depth.
  if (!matchesMagic(new Uint8Array(buf), ct)) return c.json({ error: 'invalid_signature' }, 400);

  const ext = mimeToExt(ct);
  const key = `${cfg.prefix}/${userId}/${ulid()}.${ext}`;
  await c.env.R2.put(key, buf, {
    httpMetadata: { contentType: ct, cacheControl: 'public, max-age=31536000, immutable' },
  });
  return c.json({ url: `/media/${key}`, key });
});

uploadRouter.get('/file/:key{.+}', async (c) => {
  // Simple media proxy. Anyone can fetch; URLs are unguessable (ULID + userId).
  const key = c.req.param('key');
  if (!key) return c.json({ error: 'invalid_key' }, 400);
  const obj = await c.env.R2.get(key);
  if (!obj) return c.json({ error: 'not_found' }, 404);
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('etag', obj.httpEtag);
  return new Response(obj.body, { headers });
});

function mimeToExt(ct: string): string {
  switch (ct) {
    case 'image/png':
      return 'png';
    case 'image/jpeg':
      return 'jpg';
    case 'image/gif':
      return 'gif';
    case 'image/webp':
      return 'webp';
    default:
      return 'bin';
  }
}

function matchesMagic(b: Uint8Array, ct: string): boolean {
  if (b.length < 12) return false;
  if (ct === 'image/png')
    return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  if (ct === 'image/jpeg') return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (ct === 'image/gif')
    return (
      b[0] === 0x47 &&
      b[1] === 0x49 &&
      b[2] === 0x46 &&
      b[3] === 0x38 &&
      (b[4] === 0x37 || b[4] === 0x39) &&
      b[5] === 0x61
    );
  if (ct === 'image/webp')
    return (
      b[0] === 0x52 &&
      b[1] === 0x49 &&
      b[2] === 0x46 &&
      b[3] === 0x46 &&
      b[8] === 0x57 &&
      b[9] === 0x45 &&
      b[10] === 0x42 &&
      b[11] === 0x50
    );
  return false;
}
