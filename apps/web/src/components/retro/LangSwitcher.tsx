import { ALL_LANGS, useI18n, useT } from '@/i18n';

export function LangSwitcher({ className = '' }: { className?: string }) {
  const lang = useI18n((s) => s.lang);
  const setLang = useI18n((s) => s.setLang);
  const t = useT();
  return (
    <label className={`inline-flex items-center gap-1.5 text-xs ${className}`} aria-label={t('lang.label')}>
      <span className="text-bc-text-muted hidden sm:inline">{t('lang.label')}</span>
      <select
        value={lang}
        onChange={(e) => setLang(e.target.value as 'en' | 'ru')}
        className="bc-input !py-1 !px-2 text-sm"
      >
        {ALL_LANGS.map((l) => (
          <option key={l.id} value={l.id}>
            {l.flag} {l.label}
          </option>
        ))}
      </select>
    </label>
  );
}
