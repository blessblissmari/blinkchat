import type { Env } from '../env';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export async function verifyTurnstile(env: Env, token: string | undefined): Promise<boolean> {
  if (env.USE_TURNSTILE !== '1') return true;
  if (!token) return false;
  if (!env.TURNSTILE_SECRET_KEY) {
    console.warn('USE_TURNSTILE=1 but TURNSTILE_SECRET_KEY is missing');
    return false;
  }
  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token });
  const res = await fetch(VERIFY_URL, { method: 'POST', body });
  if (!res.ok) return false;
  const data = (await res.json()) as { success?: boolean };
  return Boolean(data.success);
}
