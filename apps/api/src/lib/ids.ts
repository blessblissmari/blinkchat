/** Lightweight ULID-ish generator suitable for Workers (no Node deps). */
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function encodeBase32(bytes: Uint8Array): string {
  let out = '';
  let bits = 0;
  let value = 0;
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += CROCKFORD[(value >> bits) & 0x1f];
    }
  }
  if (bits > 0) {
    out += CROCKFORD[(value << (5 - bits)) & 0x1f];
  }
  return out;
}

export function ulid(): string {
  const time = Date.now();
  const timeBytes = new Uint8Array(6);
  let t = time;
  for (let i = 5; i >= 0; i--) {
    timeBytes[i] = t & 0xff;
    t = Math.floor(t / 256);
  }
  const rand = new Uint8Array(10);
  crypto.getRandomValues(rand);
  const merged = new Uint8Array(16);
  merged.set(timeBytes, 0);
  merged.set(rand, 6);
  return encodeBase32(merged);
}

/** Short, URL-safe random id (for invite codes, room slugs). */
export function shortId(len = 8): string {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return encodeBase32(bytes).slice(0, len).toLowerCase();
}

/** Canonical channel id for a 1:1 DM regardless of who initiates. */
export function dmChannelId(a: string, b: string): string {
  return [a, b].sort().join(':');
}
