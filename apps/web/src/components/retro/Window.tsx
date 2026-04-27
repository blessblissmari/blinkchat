import { motion } from 'framer-motion';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

interface Props {
  title: ReactNode;
  icon?: ReactNode;
  onClose?: () => void;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  footer?: ReactNode;
}

export function Window({ title, icon, onClose, children, className = '', bodyClassName = '', footer }: Props) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.16 }}
      className={`bc-window flex flex-col ${className}`}
      role="region"
      aria-label={typeof title === 'string' ? title : undefined}
    >
      <header className="bc-window-title text-sm">
        {icon}
        <span className="flex-1 truncate">{title}</span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded bg-white/20 hover:bg-white/40 p-1"
          >
            <X size={14} />
          </button>
        )}
      </header>
      <div className={`flex-1 min-h-0 ${bodyClassName}`}>{children}</div>
      {footer ? <footer className="border-t border-bc-border bg-bc-surface-alt/40">{footer}</footer> : null}
    </motion.section>
  );
}
