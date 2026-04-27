import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { useT } from '@/i18n';
import { ReactionPicker } from './Reactions';

interface Props {
  canEdit?: boolean;
  canDelete?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  onReact: (emoji: string) => void;
  align?: 'left' | 'right';
}

/**
 * Compact action bar shown on hover next to a message bubble. Provides
 * react / edit / delete buttons. Reaction picker is rendered above the
 * trigger.
 */
export function MessageActions({
  canEdit,
  canDelete,
  onEdit,
  onDelete,
  onReact,
  align = 'left',
}: Props) {
  const t = useT();
  const [pickerOpen, setPickerOpen] = useState(false);

  return (
    <div
      className={`opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex gap-1 ${
        align === 'right' ? 'order-first' : ''
      }`}
    >
      <div className="relative inline-flex">
        <button
          type="button"
          onClick={() => setPickerOpen((v) => !v)}
          className="bc-button !p-1 !text-xs"
          aria-label={t('msg.react')}
          title={t('msg.react')}
        >
          <span aria-hidden>😊</span>
        </button>
        {pickerOpen && (
          <ReactionPicker
            onPick={(e) => {
              onReact(e);
              setPickerOpen(false);
            }}
            onClose={() => setPickerOpen(false)}
          />
        )}
      </div>
      {canEdit && (
        <button
          type="button"
          onClick={onEdit}
          className="bc-button !p-1 !text-xs"
          aria-label={t('msg.edit')}
          title={t('msg.edit')}
        >
          <Pencil size={12} />
        </button>
      )}
      {canDelete && (
        <button
          type="button"
          onClick={onDelete}
          className="bc-button !p-1 !text-xs"
          aria-label={t('msg.delete')}
          title={t('msg.delete')}
        >
          <Trash2 size={12} />
        </button>
      )}
    </div>
  );
}
