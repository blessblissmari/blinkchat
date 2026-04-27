/**
 * WebSocket helper with auto-reconnect (linear backoff up to 10s).
 * Returns a disposer that closes the socket cleanly.
 */
export interface WsClient {
  send: (payload: unknown) => void;
  close: () => void;
  isOpen: () => boolean;
}

export interface WsHandlers {
  onMessage: (data: unknown) => void;
  onOpen?: () => void;
  onClose?: () => void;
}

/** Mirror of API_BASE in api.ts so dev proxy still works. */
const API_BASE: string = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

function wsUrl(path: string): string {
  if (API_BASE) {
    return API_BASE.replace(/^http/i, 'ws') + path;
  }
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}${path}`;
}

export function connectWs(path: string, handlers: WsHandlers): WsClient {
  let ws: WebSocket | null = null;
  let closed = false;
  let attempt = 0;
  const buffer: string[] = [];

  const open = () => {
    const url = wsUrl(path);
    ws = new WebSocket(url);
    ws.onopen = () => {
      attempt = 0;
      handlers.onOpen?.();
      while (buffer.length) ws?.send(buffer.shift()!);
    };
    ws.onmessage = (ev) => {
      try {
        handlers.onMessage(JSON.parse(ev.data));
      } catch {
        /* drop */
      }
    };
    ws.onclose = () => {
      handlers.onClose?.();
      if (closed) return;
      const delay = Math.min(10_000, 500 * 2 ** attempt++);
      setTimeout(open, delay);
    };
    ws.onerror = () => {
      ws?.close();
    };
  };
  open();

  return {
    send(payload) {
      const json = JSON.stringify(payload);
      if (ws && ws.readyState === WebSocket.OPEN) ws.send(json);
      else buffer.push(json);
    },
    close() {
      closed = true;
      ws?.close();
    },
    isOpen: () => Boolean(ws && ws.readyState === WebSocket.OPEN),
  };
}
