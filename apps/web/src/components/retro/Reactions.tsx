import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Reaction } from '@/types';

export const REACTION_EMOJIS = ['❤️', '✨', '😂', '😮', '😢', '👍', '🌷', '🔥'] as const;

interface ReactionRowProps {
  reactions: Reaction[];
  onToggle: (emoji: string) => void;
}

export function ReactionRow({ reactions, onToggle }: ReactionRowProps) {
  if (!reactions.length) return null;
  return (
    <div className="flex flex-wrap gap-1 mt-1">
      {reactions.map((r) => (
        <button
          key={r.emoji}
          type="button"
          onClick={() => onToggle(r.emoji)}
          aria-pressed={r.mine}
          className={`bc-pill !px-1.5 !py-0.5 text-xs leading-none transition ${
            r.mine ? '!bg-bc-accent/30 !border-bc-accent/60' : ''
          }`}
        >
          <span className="mr-0.5">{r.emoji}</span>
          <span className="tabular-nums">{r.count}</span>
        </button>
      ))}
    </div>
  );
}

interface PickerProps {
  /** ref to the trigger button so we can anchor the popover to it. */
  anchor: React.RefObject<HTMLElement | null>;
  onPick: (emoji: string) => void;
  onClose: () => void;
}

/**
 * Reaction picker rendered through a portal with `position: fixed`, so it
 * isn't clipped by overflow:auto chat containers and never falls outside
 * the viewport. Computes its own coordinates from the trigger's bounding
 * rect, flipping above/below to stay on screen.
 */
export function ReactionPicker({ anchor, onPick, onClose }: PickerProps) {
  const popRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const el = anchor.current;
    const pop = popRef.current;
    if (!el || !pop) return;
    const r = el.getBoundingClientRect();
    const popRect = pop.getBoundingClientRect();
    const margin = 6;
    // prefer above the trigger; flip below if no room.
    let top = r.top - popRect.height - margin;
    if (top < margin) top = r.bottom + margin;
    // horizontally centre on trigger, then clamp into viewport.
    let left = r.left + r.width / 2 - popRect.width / 2;
    const maxLeft = window.innerWidth - popRect.width - margin;
    if (left < margin) left = margin;
    if (left > maxLeft) left = maxLeft;
    setPos({ top, left });
  }, [anchor]);

  // close on outside click / Escape / scroll / resize.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const pop = popRef.current;
      const el = anchor.current;
      const t = e.target as Node | null;
      if (!t) return;
      if (pop && pop.contains(t)) return;
      if (el && el.contains(t)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onClose, true);
    window.addEventListener('resize', onClose);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onClose, true);
      window.removeEventListener('resize', onClose);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div
      ref={popRef}
      role="menu"
      style={{
        position: 'fixed',
        top: pos?.top ?? -9999,
        left: pos?.left ?? -9999,
        visibility: pos ? 'visible' : 'hidden',
        zIndex: 50,
      }}
      className="flex gap-0.5 bc-card !p-1 shadow-lg"
    >
      {REACTION_EMOJIS.map((e) => (
        <button
          key={e}
          type="button"
          aria-label={`react ${e}`}
          onClick={() => {
            onPick(e);
          }}
          className="text-base hover:scale-125 transition w-7 h-7 grid place-items-center"
        >
          {e}
        </button>
      ))}
    </div>,
    document.body,
  );
}

export function ReactionTrigger({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="bc-button !p-1 !text-xs"
      aria-label="React"
      title="React"
    >
      <span aria-hidden>😊</span>
    </button>
  );
}
