/**
 * Web Push subscription helper for the browser.
 *
 *   - `loadPushConfig()` fetches the VAPID public key from the API.
 *   - `subscribePush()` registers the SW, asks for permission, subscribes to
 *     the browser push service, and POSTs the subscription to our API.
 *   - `unsubscribePush()` reverses the above.
 *   - `currentPushState()` reports the runtime state for UI toggles.
 */
import { api } from './api';

export interface PushConfig {
  vapidPublicKey: string | null;
  enabled: boolean;
}

export type PushState =
  | 'unsupported'
  | 'disabled-server'
  | 'denied'
  | 'unsubscribed'
  | 'subscribed';

function urlBase64ToBuffer(b64: string): ArrayBuffer {
  const padding = '='.repeat((4 - (b64.length % 4)) % 4);
  const base64 = (b64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buf = new ArrayBuffer(raw.length);
  const view = new Uint8Array(buf);
  for (let i = 0; i < raw.length; i++) view[i] = raw.charCodeAt(i);
  return buf;
}

function bufToB64Url(buf: ArrayBuffer | null): string {
  if (!buf) return '';
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

// We memoise only successful loads. A failed fetch (offline, transient
// 5xx) used to be cached forever, leaving the UI stuck on
// "disabled-server" until reload — now subsequent calls retry instead.
let cachedConfig: PushConfig | null = null;

export async function loadPushConfig(): Promise<PushConfig> {
  if (cachedConfig) return cachedConfig;
  try {
    const cfg = await api<PushConfig>('/api/push/config');
    cachedConfig = cfg;
    return cfg;
  } catch {
    return { vapidPublicKey: null, enabled: false };
  }
}

async function ensureRegistration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration('/');
  if (existing) return existing;
  return navigator.serviceWorker.register('/sw.js', { scope: '/' });
}

function subToJson(sub: PushSubscription): Record<string, unknown> {
  // PushSubscription.toJSON() exists but its type is `unknown`; build manually
  // so we always emit p256dh + auth in the format our API expects.
  const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  return {
    endpoint: json.endpoint ?? sub.endpoint,
    keys: {
      p256dh: json.keys?.p256dh ?? bufToB64Url(sub.getKey('p256dh')),
      auth: json.keys?.auth ?? bufToB64Url(sub.getKey('auth')),
    },
  };
}

export async function currentPushState(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  const cfg = await loadPushConfig();
  if (!cfg.enabled || !cfg.vapidPublicKey) return 'disabled-server';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration('/');
  if (!reg) return 'unsubscribed';
  const sub = await reg.pushManager.getSubscription();
  return sub ? 'subscribed' : 'unsubscribed';
}

export async function subscribePush(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  const cfg = await loadPushConfig();
  if (!cfg.enabled || !cfg.vapidPublicKey) return 'disabled-server';
  if (Notification.permission === 'default') {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'unsubscribed';
  } else if (Notification.permission === 'denied') {
    return 'denied';
  }
  const reg = await ensureRegistration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToBuffer(cfg.vapidPublicKey),
    });
  }
  await api('/api/push/subscribe', { method: 'POST', body: subToJson(sub) });
  return 'subscribed';
}

export async function unsubscribePush(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    try {
      await api('/api/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } });
    } catch {
      /* network error — best-effort */
    }
    await sub.unsubscribe().catch(() => undefined);
  }
  return 'unsubscribed';
}

export async function sendTestPush(): Promise<{ sent: number; removed: number }> {
  return api<{ sent: number; removed: number }>('/api/push/test', { method: 'POST' });
}
