import React, { useEffect, useState } from 'react';
import { BrandMark } from './BrandMark';
import { SilverMistBackdrop } from './SilverMistBackdrop';

const INTRO_STORAGE_KEY = 'pg_intro_seen_silvermist_v1';

/**
 * Brief SilverMist intro shown at most once per session.
 * Never delays navigation or reduced-motion users.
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
      // Ignore storage access errors
    }

    const fadeTimer = window.setTimeout(() => setFading(true), 460);
    const doneTimer = window.setTimeout(() => {
      setVisible(false);
      onComplete?.();
    }, 700);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [visible, onComplete]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center transition-opacity duration-240 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        backgroundColor: 'var(--pg-bg)',
        transitionTimingFunction: 'var(--ease-liquid)',
      }}
    >
      <SilverMistBackdrop />

      <div className="relative z-10 flex flex-col items-center gap-4 px-6 text-center">
        <div className="pg-glass-panel flex h-16 w-16 items-center justify-center rounded-2xl text-[var(--pg-text-primary)] pg-animate-seal">
          <BrandMark size={38} animated />
        </div>
        <span className="pg-wordmark-reveal font-display text-[24px] font-semibold tracking-tight text-[var(--pg-text-primary)]">
          PolicyGuard
        </span>
      </div>
    </div>
  );
}
