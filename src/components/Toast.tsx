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
      className="fixed bottom-24 md:bottom-6 right-4 md:right-6 z-[80] flex flex-col gap-2 max-w-xs sm:max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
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
            className="pg-glass-modal pg-animate-modal pointer-events-auto rounded-2xl px-4 py-3 flex items-center gap-3 text-[13.5px] text-[var(--pg-text-primary)]"
          >
            <Icon className="h-4.5 w-4.5 shrink-0" style={{ color: accent }} aria-hidden="true" />
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => onDismiss(t.id)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)] hover:bg-[var(--pg-divider)] transition-colors cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
