import { useState } from 'react';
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
  onPick: (emoji: string) => void;
  onClose: () => void;
}

export function ReactionPicker({ onPick, onClose }: PickerProps) {
  return (
    <div
      onMouseLeave={onClose}
      className="absolute bottom-full mb-1 z-10 flex gap-0.5 bc-card !p-1 shadow-lg"
    >
      {REACTION_EMOJIS.map((e) => (
        <button
          key={e}
          type="button"
          aria-label={`react ${e}`}
          onClick={() => {
            onPick(e);
            onClose();
          }}
          className="text-base hover:scale-125 transition w-7 h-7 grid place-items-center"
        >
          {e}
        </button>
      ))}
    </div>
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

/** Combined picker + trigger: usually you want this. */
export function ReactionMenu({ onPick }: { onPick: (emoji: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative inline-flex">
      <ReactionTrigger onClick={() => setOpen((v) => !v)} />
      {open && <ReactionPicker onPick={onPick} onClose={() => setOpen(false)} />}
    </div>
  );
}
