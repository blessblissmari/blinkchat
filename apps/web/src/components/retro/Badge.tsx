import { useEffect, useState } from 'react';
import { loadBadgeCatalog, type BadgeMeta } from '@/lib/badges';

interface Props {
  id: string;
}

/** Built-in fallbacks so the UI doesn't go bare if the catalog fetch is slow. */
const FALLBACK: Record<string, { label: string; emoji?: string; kind?: string }> = {
  founder: { label: 'FOUNDER', emoji: '★' },
  early: { label: 'EARLY-BIRD', emoji: '🐣' },
  artist: { label: 'ARTIST', emoji: '🎨' },
  hostess: { label: 'HOSTESS', emoji: '🏠' },
  blink: { label: 'BLINK', emoji: '✨' },
  plus: { label: 'PLUS', emoji: '💖', kind: 'plus' },
};

export function Badge({ id }: Props) {
  const [meta, setMeta] = useState<BadgeMeta | null>(null);
  useEffect(() => {
    let alive = true;
    void loadBadgeCatalog().then((cat) => {
      if (alive) setMeta(cat[id] ?? null);
    });
    return () => {
      alive = false;
    };
  }, [id]);

  const fallback = FALLBACK[id];
  const label = meta?.label ?? fallback?.label ?? id.toUpperCase();
  const emoji = meta?.emoji ?? fallback?.emoji ?? '';
  const kind = meta?.kind ?? fallback?.kind ?? 'classic';
  const cls = `bc-badge${kind === 'plus' ? ' bc-badge-plus' : ''}`;
  return (
    <span className={cls} title={meta?.description ?? id}>
      {emoji ? <span aria-hidden className="mr-1">{emoji}</span> : null}
      {label}
    </span>
  );
}
