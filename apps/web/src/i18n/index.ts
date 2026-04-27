import { create } from 'zustand';
import { STRINGS, type Key, type Lang } from './strings';

const STORAGE_KEY = 'bc.lang';

function detectLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'ru') return saved;
  } catch {
    /* ignore */
  }
  if (typeof navigator !== 'undefined') {
    const nav = navigator.language?.toLowerCase() ?? '';
    if (nav.startsWith('ru') || nav.startsWith('uk') || nav.startsWith('be')) return 'ru';
  }
  return 'en';
}

interface I18nState {
  lang: Lang;
  setLang: (l: Lang) => void;
}

export const useI18n = create<I18nState>((set) => ({
  lang: detectLang(),
  setLang: (l) => {
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* ignore */
    }
    document.documentElement.lang = l;
    set({ lang: l });
  },
}));

/** Hook returning a translator bound to current language. */
export function useT(): (key: Key, vars?: Record<string, string | number>) => string {
  const lang = useI18n((s) => s.lang);
  return (key, vars) => translate(lang, key, vars);
}

export function translate(lang: Lang, key: Key, vars?: Record<string, string | number>): string {
  const dict = STRINGS[lang] as Record<string, string>;
  const fallback = STRINGS.en as Record<string, string>;
  let raw: string = dict[key] ?? fallback[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      raw = raw.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
  }
  return raw;
}

export const ALL_LANGS: { id: Lang; label: string; flag: string }[] = [
  { id: 'en', label: 'English', flag: '🇬🇧' },
  { id: 'ru', label: 'Русский', flag: '🇷🇺' },
];
