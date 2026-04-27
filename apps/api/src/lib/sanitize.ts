/**
 * Server-side text sanitization.
 *
 * BlinkChat does NOT render user-supplied HTML. Inputs are normalized and
 * length-capped here; the frontend renders the result as plain text + a safe
 * autolinker.
 */

const TAG_RE = /<\/?[a-zA-Z][^>]*>/g;
const ZERO_WIDTH = /[\u200B-\u200D\uFEFF]/g;

export interface SanitizeOpts {
  maxLength: number;
  allowNewlines?: boolean;
}

export function sanitizeText(input: unknown, opts: SanitizeOpts): string {
  if (typeof input !== 'string') return '';
  let out = input.normalize('NFC');
  out = out.replaceAll('\r\n', '\n').replaceAll('\r', '\n');
  if (!opts.allowNewlines) out = out.replaceAll('\n', ' ');
  out = out.replace(TAG_RE, '');
  out = out.replace(ZERO_WIDTH, '');
  out = out.replace(/[ \t]+/g, ' ');
  out = out.trim();
  if (out.length > opts.maxLength) out = out.slice(0, opts.maxLength);
  return out;
}

export function sanitizeUsername(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const v = input.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(v)) return null;
  return v;
}

export function sanitizeSlug(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const v = input.trim().toLowerCase();
  if (!/^[a-z0-9-]{3,32}$/.test(v)) return null;
  return v;
}

export const STATUS_VALUES = ['online', 'away', 'busy', 'invisible', 'offline'] as const;
export type StatusValue = (typeof STATUS_VALUES)[number];

export const THEME_VALUES = [
  'msn-classic',
  'windows-xp',
  'aero',
  'pixel-room',
  'emo-night',
  'cyber-cafe',
] as const;
export type ThemeValue = (typeof THEME_VALUES)[number];

export function isStatus(v: unknown): v is StatusValue {
  return typeof v === 'string' && (STATUS_VALUES as readonly string[]).includes(v);
}

export function isTheme(v: unknown): v is ThemeValue {
  return typeof v === 'string' && (THEME_VALUES as readonly string[]).includes(v);
}
