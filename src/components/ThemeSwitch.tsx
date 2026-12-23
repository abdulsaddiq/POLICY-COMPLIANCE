import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

export type ThemeMode = 'light' | 'dark' | 'system';

const OPTIONS: Array<{ value: ThemeMode; label: string; Icon: typeof Sun }> = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'system', label: 'System', Icon: Monitor },
];

export function ThemeSwitch({
  mode,
  onChange,
}: {
  mode: ThemeMode;
  onChange: (next: ThemeMode) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Color theme"
      className="inline-flex items-center rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] p-0.5"
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const active = mode === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={`${label} theme`}
            title={`${label} theme`}
            onClick={() => onChange(value)}
            className={`pg-btn inline-flex h-7 w-7 items-center justify-center rounded-[4px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 ${
              active
                ? 'bg-[var(--pg-primary)] text-[var(--pg-primary-fg)] shadow-xs'
                : 'text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)]'
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
