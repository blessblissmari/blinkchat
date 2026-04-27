/**
 * Tiny API client. Adds the X-BlinkChat-Client header on state-changing
 * requests (the API rejects POST/PATCH/DELETE without it as a CSRF mitigation)
 * and always includes credentials so the session cookie is sent.
 */

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
  ) {
    super(message);
  }
}

interface ApiOptions {
  method?: string;
  body?: unknown;
  raw?: BodyInit;
  contentType?: string;
}

/**
 * In prod (Pages) we point at the Worker URL via `VITE_API_URL`. In dev the
 * Vite proxy forwards `/api`, `/ws`, `/media`, `/config` to localhost:8787 so
 * we leave the prefix empty.
 */
export const API_BASE: string = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export function apiUrl(path: string): string {
  if (/^https?:/i.test(path)) return path;
  return `${API_BASE}${path}`;
}

export async function api<T = unknown>(path: string, opts: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    'X-BlinkChat-Client': 'web',
  };
  let body: BodyInit | undefined;
  if (opts.raw !== undefined) {
    body = opts.raw;
    if (opts.contentType) headers['Content-Type'] = opts.contentType;
  } else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(apiUrl(path), {
    method: opts.method ?? 'GET',
    credentials: 'include',
    headers,
    body,
  });
  if (!res.ok) {
    let code = 'http_error';
    try {
      const j = (await res.json()) as { error?: string };
      if (j.error) code = j.error;
    } catch {
      /* ignore */
    }
    throw new ApiError(`${res.status} ${code}`, res.status, code);
  }
  // 204 etc.
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}
