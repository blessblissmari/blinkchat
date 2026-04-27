/** Renders a sanitized text body as plain text + safe link autolinker. */
import React from 'react';

const URL_RE = /(https?:\/\/[^\s<]+)/gi;

export function renderBody(body: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let last = 0;
  body.replace(URL_RE, (match, _g, idx: number) => {
    if (idx > last) out.push(body.slice(last, idx));
    out.push(
      React.createElement(
        'a',
        {
          key: `${idx}-link`,
          href: match,
          target: '_blank',
          rel: 'noreferrer noopener',
          className: 'underline hover:opacity-80',
        },
        match,
      ),
    );
    last = idx + match.length;
    return match;
  });
  if (last < body.length) out.push(body.slice(last));
  return out;
}

export function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const sec = Math.floor(diff / 1000);
  if (sec < 5) return 'just now';
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day}d ago`;
  return new Date(ts).toLocaleDateString();
}
