import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Layers,
  Moon,
  MousePointerClick,
  Palette,
  Sun,
} from 'lucide-react';
import {
  THEME_PALETTES,
  type SurfaceStyle,
  type ThemeMode,
  type ThemePaletteId,
  type ThemePreferences,
} from '../lib/themePreferences';

export type ResolvedTheme = ThemeMode;

interface ThemeControlsProps {
  prefs: ThemePreferences;
  onUpdate: (patch: Partial<ThemePreferences>, origin?: { x: number; y: number }) => void;
}

function getClickOrigin(e: React.MouseEvent<HTMLElement>): { x: number; y: number } {
  const rect = e.currentTarget.getBoundingClientRect();
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  };
}

/**
 * Google Workspace–inspired interactive theme controls:
 * 1) Theme Studio popover (5 Material You color palettes, Light/Dark, Surface style, Cursor glow)
 * 2) Instant 1-tap Sun / Moon toggle button
 */
export function ThemeStudio({ prefs, onUpdate }: ThemeControlsProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const isDark = prefs.mode === 'dark';
  const activePalette =
    THEME_PALETTES.find((p) => p.id === prefs.palette) ?? THEME_PALETTES[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function selectPalette(id: ThemePaletteId, e: React.MouseEvent<HTMLButtonElement>) {
    onUpdate({ palette: id }, getClickOrigin(e));
  }

  function selectMode(mode: ThemeMode, e: React.MouseEvent<HTMLButtonElement>) {
    if (prefs.mode === mode) return;
    onUpdate({ mode }, getClickOrigin(e));
  }

  function selectSurface(surface: SurfaceStyle) {
    if (prefs.surface === surface) return;
    onUpdate({ surface });
  }

  return (
    <div className="flex items-center gap-2 shrink-0" ref={rootRef}>
      {/* Interactive Palette Studio Trigger */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={`Customize theme (${activePalette.name})`}
          title="Customize theme & colors"
          className={`pg-btn inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-[13px] font-medium cursor-pointer whitespace-nowrap shrink-0 ${
            open
              ? 'bg-[var(--pg-tonal-bg)] text-[var(--pg-tonal-fg)] border-[var(--pg-tonal-border)]'
              : 'bg-[var(--pg-surface)] text-[var(--pg-text-primary)] border-[var(--pg-border)] hover:bg-[var(--pg-surface-elevated)] hover:border-[var(--pg-border-strong)]'
          }`}
        >
          <span
            className="h-3 w-3 rounded-full shrink-0 border border-black/10 dark:border-white/20 transition-colors"
            style={{
              backgroundColor: isDark ? activePalette.swatchDark : activePalette.swatchLight,
            }}
            aria-hidden="true"
          />
          <Palette className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Themes</span>
        </button>

        {open && (
          <div
            role="dialog"
            aria-label="Theme studio"
            className="pg-glass-modal pg-animate-dropdown absolute right-0 mt-2.5 w-[292px] sm:w-[312px] rounded-[22px] overflow-hidden z-50"
          >
            {/* Subtle 4-color Google hairline accent */}
            <div className="pg-google-bar" aria-hidden="true" />

            <div className="p-4 space-y-4">
              {/* Header */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-[15px] font-semibold text-[var(--pg-text-primary)] leading-tight">
                    Customize theme
                  </h3>
                  <p className="text-[12px] text-[var(--pg-text-muted)] mt-0.5">
                    {activePalette.name} · {isDark ? 'Dark' : 'Light'}
                  </p>
                </div>
                <span className="text-[11px] font-medium text-[var(--pg-text-muted)] whitespace-nowrap">
                  Auto-saved
                </span>
              </div>

              {/* 5 Google Material You Color Swatches */}
              <div className="space-y-2">
                <div className="text-[12px] font-medium text-[var(--pg-text-secondary)]">
                  Color palette
                </div>
                <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label="Color palette">
                  {THEME_PALETTES.map((p) => {
                    const selected = prefs.palette === p.id;
                    const primarySwatch = isDark ? p.swatchDark : p.swatchLight;
                    const tonalSwatch = isDark ? p.tonalDark : p.tonalLight;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-label={p.name}
                        title={p.name}
                        onClick={(e) => selectPalette(p.id, e)}
                        className={`pg-btn group relative flex flex-col items-center justify-center rounded-2xl p-2 cursor-pointer border transition-all ${
                          selected
                            ? 'bg-[var(--pg-tonal-bg)] border-[var(--pg-primary)] ring-1 ring-[var(--pg-primary)]/30'
                            : 'bg-[var(--pg-surface-elevated)] border-transparent hover:border-[var(--pg-border)]'
                        }`}
                      >
                        <span
                          className="relative flex h-8 w-8 items-center justify-center rounded-full overflow-hidden shadow-xs"
                          style={{
                            background: `linear-gradient(135deg, ${primarySwatch} 0% 54%, ${tonalSwatch} 54% 100%)`,
                          }}
                        >
                          {selected && (
                            <span
                              className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--pg-primary-fg)] text-[var(--pg-primary)] shadow-xs pg-animate-modal"
                              aria-hidden="true"
                            >
                              <Check className="h-3 w-3 stroke-[3]" />
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between text-[11.5px] text-[var(--pg-text-muted)] px-0.5">
                  <span>{activePalette.name}</span>
                  <span>{activePalette.inspiration} preset</span>
                </div>
              </div>

              {/* Appearance Mode Segmented Pill */}
              <div className="space-y-2 pt-3 border-t border-[var(--pg-divider)]">
                <div className="text-[12px] font-medium text-[var(--pg-text-secondary)]">
                  Appearance
                </div>
                <div className="grid grid-cols-2 gap-1.5 rounded-full bg-[var(--pg-chip-bg)] p-1">
                  <button
                    type="button"
                    aria-pressed={!isDark}
                    onClick={(e) => selectMode('light', e)}
                    className={`pg-btn inline-flex items-center justify-center gap-1.5 rounded-full py-2 px-3 text-[12.5px] font-medium cursor-pointer whitespace-nowrap ${
                      !isDark
                        ? 'bg-[var(--pg-card)] text-[var(--pg-text-primary)] shadow-xs'
                        : 'text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)]'
                    }`}
                  >
                    <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Light</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={isDark}
                    onClick={(e) => selectMode('dark', e)}
                    className={`pg-btn inline-flex items-center justify-center gap-1.5 rounded-full py-2 px-3 text-[12.5px] font-medium cursor-pointer whitespace-nowrap ${
                      isDark
                        ? 'bg-[var(--pg-card)] text-[var(--pg-text-primary)] shadow-xs'
                        : 'text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)]'
                    }`}
                  >
                    <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Dark</span>
                  </button>
                </div>
              </div>

              {/* Surface Depth Toggle */}
              <div className="space-y-2 pt-3 border-t border-[var(--pg-divider)]">
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--pg-text-secondary)]">
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Surface style</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 rounded-full bg-[var(--pg-chip-bg)] p-1">
                  <button
                    type="button"
                    aria-pressed={prefs.surface === 'tonal'}
                    onClick={() => selectSurface('tonal')}
                    className={`pg-btn rounded-full py-1.5 px-3 text-[12.5px] font-medium cursor-pointer whitespace-nowrap ${
                      prefs.surface === 'tonal'
                        ? 'bg-[var(--pg-card)] text-[var(--pg-text-primary)] shadow-xs'
                        : 'text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)]'
                    }`}
                  >
                    Flat tonal
                  </button>
                  <button
                    type="button"
                    aria-pressed={prefs.surface === 'elevated'}
                    onClick={() => selectSurface('elevated')}
                    className={`pg-btn rounded-full py-1.5 px-3 text-[12.5px] font-medium cursor-pointer whitespace-nowrap ${
                      prefs.surface === 'elevated'
                        ? 'bg-[var(--pg-card)] text-[var(--pg-text-primary)] shadow-xs'
                        : 'text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)]'
                    }`}
                  >
                    Soft elevated
                  </button>
                </div>
              </div>

              {/* Interactive Cursor Glow Toggle */}
              <button
                type="button"
                role="switch"
                aria-checked={prefs.cursorFx}
                onClick={() => onUpdate({ cursorFx: !prefs.cursorFx })}
                className="pg-btn w-full flex items-center justify-between gap-3 rounded-2xl px-3 py-2.5 bg-[var(--pg-surface-elevated)] hover:bg-[var(--pg-chip-hover)] cursor-pointer border border-transparent"
              >
                <span className="flex items-center gap-2 text-[12.5px] font-medium text-[var(--pg-text-primary)]">
                  <MousePointerClick className="h-4 w-4 text-[var(--pg-primary)]" aria-hidden="true" />
                  <span>Interactive cursor glow</span>
                </span>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ${
                    prefs.cursorFx ? 'bg-[var(--pg-primary)]' : 'bg-[var(--pg-border)]'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-[var(--pg-primary-fg)] transition-transform duration-200 ${
                      prefs.cursorFx ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Quick 1-Tap Light / Dark Switch */}
      <button
        type="button"
        onClick={(e) => selectMode(isDark ? 'light' : 'dark', e)}
        aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        aria-pressed={isDark}
        className="pg-btn pg-tap-ring relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface)] text-[var(--pg-text-primary)] hover:bg-[var(--pg-tonal-bg)] hover:text-[var(--pg-tonal-fg)] hover:border-[var(--pg-tonal-border)] cursor-pointer shrink-0 overflow-hidden"
      >
        <Sun
          className={`h-[18px] w-[18px] absolute transition-all duration-240 ${
            isDark
              ? 'rotate-90 scale-0 opacity-0'
              : 'rotate-0 scale-100 opacity-100 text-[var(--pg-primary)]'
          }`}
          style={{ transitionTimingFunction: 'var(--ease-spring)' }}
          aria-hidden="true"
        />
        <Moon
          className={`h-[18px] w-[18px] absolute transition-all duration-240 ${
            isDark
              ? 'rotate-0 scale-100 opacity-100 text-[var(--pg-primary)]'
              : '-rotate-90 scale-0 opacity-0'
          }`}
          style={{ transitionTimingFunction: 'var(--ease-spring)' }}
          aria-hidden="true"
        />
      </button>
    </div>
  );
}

/** Backwards-compatible simple Sun/Moon toggle */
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
      className="pg-btn pg-tap-ring relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--pg-border)] bg-[var(--pg-surface)] text-[var(--pg-text-primary)] hover:bg-[var(--pg-tonal-bg)] hover:border-[var(--pg-tonal-border)] cursor-pointer shrink-0 overflow-hidden"
    >
      <Sun
        className={`h-[18px] w-[18px] absolute transition-all duration-240 ${
          isDark
            ? 'rotate-90 scale-0 opacity-0 text-[var(--pg-primary)]'
            : 'rotate-0 scale-100 opacity-100 text-[var(--pg-primary)]'
        }`}
        style={{ transitionTimingFunction: 'var(--ease-spring)' }}
        aria-hidden="true"
      />
      <Moon
        className={`h-[18px] w-[18px] absolute transition-all duration-240 ${
          isDark
            ? 'rotate-0 scale-100 opacity-100 text-[var(--pg-primary)]'
            : '-rotate-90 scale-0 opacity-0 text-[var(--pg-primary)]'
        }`}
        style={{ transitionTimingFunction: 'var(--ease-spring)' }}
        aria-hidden="true"
      />
    </button>
  );
}
