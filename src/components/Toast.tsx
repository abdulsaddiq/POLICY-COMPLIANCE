import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  tone: 'success' | 'error' | 'info';
  message: string;
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-5 right-5 z-[80] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2.5rem)] pointer-events-none"
    >
      {toasts.map((t) => {
        const Icon =
          t.tone === 'success' ? CheckCircle2 : t.tone === 'error' ? AlertCircle : Info;
        const accent =
          t.tone === 'success'
            ? 'var(--pg-compliant)'
            : t.tone === 'error'
              ? 'var(--pg-non-compliant)'
              : 'var(--pg-info)';

        return (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className="pg-glass-modal pg-animate-modal pointer-events-auto rounded-lg px-4 py-3 flex items-start gap-3 text-sm text-[var(--pg-text-primary)]"
          >
            <Icon className="h-4 w-4 shrink-0 mt-0.5" style={{ color: accent }} aria-hidden="true" />
            <span className="flex-1 leading-snug text-[13px]">{t.message}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => onDismiss(t.id)}
              className="text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)] cursor-pointer p-0.5"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
