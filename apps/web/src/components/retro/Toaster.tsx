import { create } from 'zustand';
import { AnimatePresence, motion } from 'framer-motion';

interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'error' | 'ok';
}

interface ToastState {
  toasts: Toast[];
  push: (text: string, kind?: Toast['kind']) => void;
  dismiss: (id: number) => void;
}

let nextId = 1;
export const useToasts = create<ToastState>((set, get) => ({
  toasts: [],
  push: (text, kind = 'info') => {
    const id = nextId++;
    set({ toasts: [...get().toasts, { id, text, kind }] });
    setTimeout(() => get().dismiss(id), 4000);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  return (
    <div className="fixed top-3 right-3 z-50 flex flex-col gap-2" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className={`bc-card px-3 py-2 text-sm shadow-glass ${
              t.kind === 'error' ? 'border-bc-danger text-bc-danger' : ''
            }`}
            role={t.kind === 'error' ? 'alert' : 'status'}
          >
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function toast(text: string, kind: Toast['kind'] = 'info') {
  useToasts.getState().push(text, kind);
}
