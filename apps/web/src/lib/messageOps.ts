import type { Message, Reaction } from '@/types';

export interface ReactEvent {
  id: string;
  emoji: string;
  userId: string;
  action: 'added' | 'removed';
}

/**
 * Apply a `react` WS event (or local optimistic update) to a list of
 * messages. Returns a new array.
 */
export function applyReact<T extends Message>(messages: T[], ev: ReactEvent, viewerId: string): T[] {
  return messages.map((m) => {
    if (m.id !== ev.id) return m;
    const reactions: Reaction[] = m.reactions ? [...m.reactions] : [];
    const idx = reactions.findIndex((r) => r.emoji === ev.emoji);
    const isMe = ev.userId === viewerId;
    if (ev.action === 'added') {
      if (idx === -1) {
        reactions.push({ emoji: ev.emoji, count: 1, mine: isMe });
      } else {
        const cur = reactions[idx]!;
        reactions[idx] = { ...cur, count: cur.count + 1, mine: cur.mine || isMe };
      }
    } else if (idx !== -1) {
      const cur = reactions[idx]!;
      const nextCount = cur.count - 1;
      if (nextCount <= 0) {
        reactions.splice(idx, 1);
      } else {
        reactions[idx] = { ...cur, count: nextCount, mine: isMe ? false : cur.mine };
      }
    }
    return { ...m, reactions };
  });
}

/** Optimistic toggle for the viewer's own click. */
export function toggleMyReaction<T extends Message>(
  messages: T[],
  id: string,
  emoji: string,
): { messages: T[]; action: 'added' | 'removed' } {
  let action: 'added' | 'removed' = 'added';
  const next = messages.map((m) => {
    if (m.id !== id) return m;
    const reactions: Reaction[] = m.reactions ? [...m.reactions] : [];
    const idx = reactions.findIndex((r) => r.emoji === emoji);
    const cur = idx === -1 ? null : reactions[idx]!;
    if (cur && cur.mine) {
      action = 'removed';
      const nextCount = cur.count - 1;
      if (nextCount <= 0) reactions.splice(idx, 1);
      else reactions[idx] = { ...cur, count: nextCount, mine: false };
    } else if (cur) {
      reactions[idx] = { ...cur, count: cur.count + 1, mine: true };
    } else {
      reactions.push({ emoji, count: 1, mine: true });
    }
    return { ...m, reactions };
  });
  return { messages: next, action };
}

export function applyEdit<T extends Message>(messages: T[], id: string, body: string, editedAt: number): T[] {
  return messages.map((m) => (m.id === id ? { ...m, body, editedAt } : m));
}

export function applyDelete<T extends Message>(messages: T[], id: string): T[] {
  return messages.filter((m) => m.id !== id);
}
