import React, { useEffect, useState } from 'react';
import { BrandMark } from './BrandMark';

const INTRO_STORAGE_KEY = 'pg_intro_seen_v2';

/**
 * Refined ~880ms first-load experience shown at most once per browser session.
 * Never delays navigation, theme switches, submissions, uploads, or reduced-motion users.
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

    const fadeTimer = window.setTimeout(() => setFading(true), 620);
    const doneTimer = window.setTimeout(() => {
      setVisible(false);
      onComplete?.();
    }, 900);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [visible, onComplete]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center transition-opacity duration-300 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        backgroundColor: 'var(--pg-bg)',
        transitionTimingFunction: 'var(--ease-liquid)',
      }}
    >
      {/* Subtle matching ambient light so theme reveal feels seamless */}
      <div className="pg-ambient-layer" aria-hidden="true">
        <div className="pg-ambient-field pg-ambient-teal" />
        <div className="pg-ambient-field pg-ambient-indigo" />
      </div>

      <div className="relative z-10 flex flex-col items-center gap-4 px-6 text-center">
        <div className="pg-glass flex h-16 w-16 items-center justify-center rounded-2xl text-[var(--pg-text-primary)]">
          <BrandMark size={38} animated />
        </div>
        <span className="pg-wordmark-reveal font-display text-[22px] font-semibold tracking-tight text-[var(--pg-text-primary)]">
          PolicyGuard
        </span>
      </div>
    </div>
  );
}
