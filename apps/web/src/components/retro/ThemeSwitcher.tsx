import { ALL_THEMES, setTheme } from '@/store/theme';
import type { Theme } from '@/types';

interface Props {
  value: Theme;
  onChange?: (t: Theme) => void;
  className?: string;
  /** When true, only changes the local DOM theme; useful on landing page. */
  localOnly?: boolean;
}

export function ThemeSwitcher({ value, onChange, className = '', localOnly }: Props) {
  return (
    <div className={`inline-flex items-center gap-2 ${className}`}>
      <label htmlFor="theme-select" className="text-xs text-bc-text-muted">
        Theme
      </label>
      <select
        id="theme-select"
        value={value}
        onChange={(e) => {
          const t = e.target.value as Theme;
          if (localOnly) setTheme(t);
          onChange?.(t);
        }}
        className="bc-input !py-1 !px-2 text-sm"
      >
        {ALL_THEMES.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </select>
    </div>
  );
}
