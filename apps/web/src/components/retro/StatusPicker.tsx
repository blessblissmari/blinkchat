import type { Status } from '@/types';
import { useT } from '@/i18n';
import type { Key } from '@/i18n/strings';

const OPTIONS: Status[] = ['online', 'away', 'busy', 'invisible', 'offline'];

interface Props {
  value: Status;
  onChange: (s: Status) => void;
  className?: string;
}

export function StatusPicker({ value, onChange, className = '' }: Props) {
  const t = useT();
  return (
    <div className={`inline-flex items-center gap-2 ${className}`}>
      <span className="bc-status-dot" data-status={value} />
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as Status)}
        className="bc-input !py-1 !px-2 text-sm"
        aria-label={t('status.label')}
      >
        {OPTIONS.map((o) => (
          <option key={o} value={o}>
            {t(`status.${o}` as Key)}
          </option>
        ))}
      </select>
    </div>
  );
}
