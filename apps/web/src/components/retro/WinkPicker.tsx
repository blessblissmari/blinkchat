import { useState } from 'react';
import { Heart } from 'lucide-react';
import { useT } from '@/i18n';
import type { Key } from '@/i18n/strings';

export type WinkName = 'heart' | 'kiss' | 'wave' | 'star' | 'sparkle' | 'hug';

const WINKS: { name: WinkName; emoji: string }[] = [
  { name: 'heart', emoji: '💖' },
  { name: 'kiss', emoji: '💋' },
  { name: 'wave', emoji: '👋' },
  { name: 'star', emoji: '⭐' },
  { name: 'sparkle', emoji: '✨' },
  { name: 'hug', emoji: '🫂' },
];

export function WinkPicker({ onSend }: { onSend: (name: WinkName) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative inline-flex">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="bc-button"
        aria-label={t('wink.label')}
        title={t('wink.label')}
      >
        <Heart size={14} /> {t('wink.label')}
      </button>
      {open && (
        <div
          onMouseLeave={() => setOpen(false)}
          className="absolute bottom-full mb-1 right-0 z-10 grid grid-cols-3 gap-1 bc-card !p-1 shadow-lg"
        >
          {WINKS.map((w) => (
            <button
              key={w.name}
              type="button"
              onClick={() => {
                onSend(w.name);
                setOpen(false);
              }}
              className="text-xl hover:scale-125 transition w-9 h-9 grid place-items-center"
              aria-label={t(`wink.${w.name}` as Key)}
              title={t(`wink.${w.name}` as Key)}
            >
              {w.emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Map a wink kind body (string name) → emoji + i18n key. */
export function winkDisplay(name: string): { emoji: string; key: WinkName } | null {
  const found = WINKS.find((w) => w.name === name);
  return found ? { emoji: found.emoji, key: found.name } : null;
}
