import { useEffect } from 'react';
import { useAuth } from './auth';
import type { Theme } from '@/types';

const KEY = 'bc.theme';
export const ALL_THEMES: { id: Theme; label: string }[] = [
  { id: 'msn-classic', label: 'MSN Classic' },
  { id: 'windows-xp', label: 'Windows XP' },
  { id: 'aero', label: 'Aero Glass' },
  { id: 'pixel-room', label: 'Pixel Room' },
  { id: 'emo-night', label: 'Emo Night' },
  { id: 'cyber-cafe', label: 'Cyber Cafe' },
];

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* ignore */
  }
}

export function readSavedTheme(): Theme | null {
  try {
    const v = localStorage.getItem(KEY);
    if (!v) return null;
    return v as Theme;
  } catch {
    return null;
  }
}

/** Hook that mirrors the user's profile theme onto the <html> element. */
export function useThemeSync() {
  const me = useAuth((s) => s.me);
  useEffect(() => {
    if (me?.theme) setTheme(me.theme);
    else {
      const t = readSavedTheme();
      if (t) setTheme(t);
    }
  }, [me?.theme]);
}
