import React from 'react';
import { Moon, Sun } from 'lucide-react';

export type ResolvedTheme = 'light' | 'dark';

export function ThemeSwitch({
  theme,
  onToggle,
}: {
  theme: ResolvedTheme;
  onToggle: () => void;
}) {
  const isDark = theme === 'dark';
  const nextLabel = isDark ? 'Switch to light theme' : 'Switch to dark theme';

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={nextLabel}
      title={nextLabel}
      aria-pressed={isDark}
      className="pg-btn relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--pg-border-subtle)] bg-[var(--pg-surface-elevated)]/70 text-[var(--pg-text-primary)] hover:border-[var(--pg-primary)]/45 hover:bg-[var(--pg-accent-soft)] cursor-pointer shrink-0 overflow-hidden"
    >
      <Sun
        className={`h-[18px] w-[18px] absolute transition-all duration-250 ease-out ${
          isDark
            ? 'rotate-90 scale-0 opacity-0'
            : 'rotate-0 scale-100 opacity-100'
        }`}
        aria-hidden="true"
      />
      <Moon
        className={`h-[18px] w-[18px] absolute transition-all duration-250 ease-out ${
          isDark
            ? 'rotate-0 scale-100 opacity-100'
            : '-rotate-90 scale-0 opacity-0'
        }`}
        aria-hidden="true"
      />
    </button>
  );
}
