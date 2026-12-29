import { X } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import type { ToastMessage } from '../types/guion';

interface ToastHostProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastHost({ toasts, onDismiss }: ToastHostProps) {
  const { t } = useI18n();
  if (toasts.length === 0) return null;

  return (
    <div
      data-gs-toast
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 items-center pointer-events-none max-w-[92vw]"
      role="status"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="gs-glass-popover gs-toast-in pointer-events-auto flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm text-[var(--gs-text)]"
        >
          <span className="leading-snug">{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={() => {
                toast.onAction?.();
                onDismiss(toast.id);
              }}
              className="gs-press px-2.5 py-1 rounded-md text-xs font-semibold bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {toast.actionLabel}
            </button>
          )}
          {toast.secondaryLabel && toast.onSecondary && (
            <button
              type="button"
              onClick={() => {
                toast.onSecondary?.();
                onDismiss(toast.id);
              }}
              className="gs-press px-2.5 py-1 rounded-md text-xs font-semibold border border-[var(--gs-border)] hover:bg-black/5 dark:hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {toast.secondaryLabel}
            </button>
          )}
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label={t.common.closeNotice}
            className="gs-press p-1 rounded-md text-[var(--gs-muted)] hover:text-[var(--gs-text)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
