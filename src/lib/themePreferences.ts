export type ThemeMode = 'light' | 'dark';
export type ThemePaletteId = 'blue' | 'indigo' | 'emerald' | 'amber' | 'coral';
export type SurfaceStyle = 'tonal' | 'elevated';

export interface ThemePaletteMeta {
  id: ThemePaletteId;
  name: string;
  inspiration: string;
  swatchLight: string;
  swatchDark: string;
  tonalLight: string;
  tonalDark: string;
}

export const THEME_PALETTES: ThemePaletteMeta[] = [
  {
    id: 'blue',
    name: 'Google Blue',
    inspiration: 'Workspace',
    swatchLight: '#1A73E8',
    swatchDark: '#A8C7FA',
    tonalLight: '#D3E3FD',
    tonalDark: '#0842A0',
  },
  {
    id: 'indigo',
    name: 'Gemini Indigo',
    inspiration: 'Labs',
    swatchLight: '#4C6EF5',
    swatchDark: '#B4C5FF',
    tonalLight: '#E0E7FF',
    tonalDark: '#23388F',
  },
  {
    id: 'emerald',
    name: 'Sheets Green',
    inspiration: 'Sheets',
    swatchLight: '#188038',
    swatchDark: '#81C995',
    tonalLight: '#CEEAD6',
    tonalDark: '#0F5223',
  },
  {
    id: 'amber',
    name: 'Keep Amber',
    inspiration: 'Keep',
    swatchLight: '#B06000',
    swatchDark: '#FDD663',
    tonalLight: '#FEEFC3',
    tonalDark: '#6A3B00',
  },
  {
    id: 'coral',
    name: 'Calendar Coral',
    inspiration: 'Calendar',
    swatchLight: '#C5221F',
    swatchDark: '#F28B82',
    tonalLight: '#FAD2CF',
    tonalDark: '#7C1A17',
  },
];

export interface ThemePreferences {
  mode: ThemeMode;
  palette: ThemePaletteId;
  surface: SurfaceStyle;
  cursorFx: boolean;
}

export const THEME_STORAGE_KEYS = {
  mode: 'pg_theme',
  palette: 'pg_palette',
  surface: 'pg_surface',
  cursorFx: 'pg_cursor_fx',
} as const;

export function isValidPalette(value: unknown): value is ThemePaletteId {
  return THEME_PALETTES.some((p) => p.id === value);
}

export function readInitialThemePreferences(): ThemePreferences {
  if (typeof window === 'undefined') {
    return { mode: 'light', palette: 'blue', surface: 'tonal', cursorFx: true };
  }
  try {
    const mode = localStorage.getItem(THEME_STORAGE_KEYS.mode) === 'dark' ? 'dark' : 'light';
    const rawPalette = localStorage.getItem(THEME_STORAGE_KEYS.palette);
    const palette: ThemePaletteId = isValidPalette(rawPalette) ? rawPalette : 'blue';
    const surface: SurfaceStyle =
      localStorage.getItem(THEME_STORAGE_KEYS.surface) === 'elevated' ? 'elevated' : 'tonal';
    const rawCursor = localStorage.getItem(THEME_STORAGE_KEYS.cursorFx);
    const cursorFx = rawCursor === null ? true : rawCursor === '1';
    return { mode, palette, surface, cursorFx };
  } catch {
    return { mode: 'light', palette: 'blue', surface: 'tonal', cursorFx: true };
  }
}

export function applyThemePreferencesToDom(prefs: ThemePreferences) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', prefs.mode === 'dark');
  root.dataset.theme = prefs.mode;
  root.dataset.palette = prefs.palette;
  root.dataset.surface = prefs.surface;
  root.dataset.cursorFx = prefs.cursorFx ? 'on' : 'off';

  try {
    localStorage.setItem(THEME_STORAGE_KEYS.mode, prefs.mode);
    localStorage.setItem(THEME_STORAGE_KEYS.palette, prefs.palette);
    localStorage.setItem(THEME_STORAGE_KEYS.surface, prefs.surface);
    localStorage.setItem(THEME_STORAGE_KEYS.cursorFx, prefs.cursorFx ? '1' : '0');
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

/**
 * Applies a theme update with a smooth circular reveal using the View Transitions API
 * when supported and reduced-motion is off; falls back cleanly to instant CSS transition.
 */
export function runThemeTransition(
  apply: () => void,
  origin?: { x: number; y: number }
) {
  if (typeof document === 'undefined') {
    apply();
    return;
  }
  const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const docWithVT = document as Document & {
    startViewTransition?: (cb: () => void) => { ready: Promise<void> };
  };

  if (prefersReduced || typeof docWithVT.startViewTransition !== 'function') {
    apply();
    return;
  }

  const x = origin?.x ?? window.innerWidth - 48;
  const y = origin?.y ?? 36;
  const maxRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  try {
    const transition = docWithVT.startViewTransition(() => {
      apply();
    });
    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${maxRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 420,
            easing: 'cubic-bezier(0.2, 0, 0, 1)',
            pseudoElement: '::view-transition-new(root)',
          }
        );
      })
      .catch(() => {
        // Ignore aborted transition animations
      });
  } catch {
    apply();
  }
}
