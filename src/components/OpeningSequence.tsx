import React, { useEffect, useState } from 'react';
import { BrandMark } from './BrandMark';

const INTRO_STORAGE_KEY = 'pg_intro_seen';

/**
 * Refined 880ms opening reveal shown at most once per browser session.
 * Never delays reruns, navigation, uploads, or reduced-motion users.
 */
export function OpeningSequence({ onComplete }: { onComplete?: () => void }) {
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (reduced) return false;
      return sessionStorage.getItem(INTRO_STORAGE_KEY) !== '1';
    } catch {
      return false;
    }
  });
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    try {
      sessionStorage.setItem(INTRO_STORAGE_KEY, '1');
    } catch {
      // Ignore storage restrictions
    }

    const fadeTimer = window.setTimeout(() => setFading(true), 760);
    const doneTimer = window.setTimeout(() => {
      setVisible(false);
      onComplete?.();
    }, 1020);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [visible, onComplete]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[var(--pg-bg)] transition-opacity duration-260 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{ transitionTimingFunction: 'var(--ease-editorial)' }}
    >
      <div className="flex flex-col items-center gap-4 px-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-xl border border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] text-[var(--pg-text-primary)] shadow-sm">
          <BrandMark size={38} animated />
        </div>
        <div className="pg-wordmark-reveal space-y-1">
          <div className="flex items-center justify-center gap-2">
            <span className="font-serif text-2xl font-medium tracking-tight text-[var(--pg-text-primary)]">
              PolicyGuard
            </span>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)] border border-[var(--pg-accent)]/40 px-1.5 py-0.5 rounded">
              AI
            </span>
          </div>
          <p className="text-xs tracking-wide text-[var(--pg-text-secondary)]">
            Clarity before every decision.
          </p>
        </div>
      </div>
    </div>
  );
}
