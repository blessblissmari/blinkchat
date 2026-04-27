import type { Status } from '@/types';
import { apiUrl } from '@/lib/api';

interface Props {
  src: string | null | undefined;
  username: string;
  size?: number;
  status?: Status | null;
  className?: string;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((s) => s[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export function Avatar({ src, username, size = 36, status, className = '' }: Props) {
  return (
    <div
      className={`relative inline-block shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      <div
        className="w-full h-full rounded-md overflow-hidden border border-bc-border bg-bc-surface-alt grid place-items-center text-bc-text font-semibold"
        style={{ fontSize: size * 0.4 }}
      >
        {src ? (
          <img src={apiUrl(src)} alt="" className="w-full h-full object-cover" loading="lazy" />
        ) : (
          <span aria-hidden>{initials(username)}</span>
        )}
      </div>
      {status && (
        <span
          className="bc-status-dot absolute -bottom-0.5 -right-0.5 ring-2 ring-bc-surface"
          data-status={status}
          aria-label={`status: ${status}`}
          title={status}
        />
      )}
    </div>
  );
}
