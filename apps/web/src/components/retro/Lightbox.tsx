import { useEffect } from 'react';
import { X } from 'lucide-react';
import { apiUrl } from '@/lib/api';

/**
 * Fullscreen image lightbox. Wraps a single src; controlled via parent state.
 * Close on Escape, click outside, or close button. Image is constrained to
 * 90vw / 90vh and centered on a translucent backdrop.
 */
export function Lightbox({ src, alt, onClose }: { src: string; alt?: string; onClose: () => void }) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt || 'image'}
      onClick={onClose}
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 backdrop-blur-sm p-4 animate-fadeIn"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="absolute top-3 right-3 bc-button !p-2"
      >
        <X size={16} />
      </button>
      <img
        src={apiUrl(src)}
        alt={alt ?? ''}
        onClick={(e) => e.stopPropagation()}
        className="max-w-[90vw] max-h-[90vh] rounded-md border border-bc-border shadow-2xl"
      />
    </div>
  );
}
