import type { Status } from '@/types';

const OPTIONS: { value: Status; label: string }[] = [
  { value: 'online', label: 'Online' },
  { value: 'away', label: 'Away' },
  { value: 'busy', label: 'Busy' },
  { value: 'invisible', label: 'Invisible' },
  { value: 'offline', label: 'Offline' },
];

interface Props {
  value: Status;
  onChange: (s: Status) => void;
  className?: string;
}

export function StatusPicker({ value, onChange, className = '' }: Props) {
  return (
    <div className={`inline-flex items-center gap-2 ${className}`}>
      <span className="bc-status-dot" data-status={value} />
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as Status)}
        className="bc-input !py-1 !px-2 text-sm"
        aria-label="Status"
      >
        {OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
