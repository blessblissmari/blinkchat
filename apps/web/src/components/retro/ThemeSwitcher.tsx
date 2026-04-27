import { ALL_THEMES, setTheme } from '@/store/theme';
import type { Theme } from '@/types';
import { useT } from '@/i18n';
import type { Key } from '@/i18n/strings';

interface Props {
  value: Theme;
  onChange?: (t: Theme) => void;
  className?: string;
  /** When true, only changes the local DOM theme; useful on landing page. */
  localOnly?: boolean;
}

export function ThemeSwitcher({ value, onChange, className = '', localOnly }: Props) {
  const t = useT();
  return (
    <div className={`inline-flex items-center gap-2 ${className}`}>
      <label htmlFor="theme-select" className="text-xs text-bc-text-muted">
        {t('theme.label')}
      </label>
      <select
        id="theme-select"
        value={value}
        onChange={(e) => {
          const v = e.target.value as Theme;
          if (localOnly) setTheme(v);
          onChange?.(v);
        }}
        className="bc-input !py-1 !px-2 text-sm"
      >
        {ALL_THEMES.map((th) => (
          <option key={th.id} value={th.id}>
            {t(`theme.${th.id}` as Key)}
          </option>
        ))}
      </select>
    </div>
  );
}
