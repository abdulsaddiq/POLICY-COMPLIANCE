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
      className="pg-btn pg-tap-ring relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--pg-border-strong)] bg-[var(--pg-surface-elevated)] text-[var(--pg-text-primary)] hover:border-[var(--pg-accent)]/60 hover:bg-[var(--pg-accent-soft)] cursor-pointer shrink-0 overflow-hidden"
    >
      <Sun
        className={`h-[18px] w-[18px] absolute transition-all duration-280 ${
          isDark
            ? 'rotate-90 scale-0 opacity-0 text-[var(--pg-accent)]'
            : 'rotate-0 scale-100 opacity-100 text-[var(--pg-accent)]'
        }`}
        style={{ transitionTimingFunction: 'var(--ease-spring)' }}
        aria-hidden="true"
      />
      <Moon
        className={`h-[18px] w-[18px] absolute transition-all duration-280 ${
          isDark
            ? 'rotate-0 scale-100 opacity-100 text-[var(--pg-accent)]'
            : '-rotate-90 scale-0 opacity-0 text-[var(--pg-primary)]'
        }`}
        style={{ transitionTimingFunction: 'var(--ease-spring)' }}
        aria-hidden="true"
      />
    </button>
  );
}
