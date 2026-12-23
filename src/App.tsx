import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Clock, FileText, ShieldCheck } from 'lucide-react';
import { api } from './api/client';
import { BrandMark } from './components/BrandMark';
import { OpeningSequence } from './components/OpeningSequence';
import { ThemeSwitch, type ResolvedTheme } from './components/ThemeSwitch';
import { ToastStack, type ToastItem } from './components/Toast';
import { ComplianceCheckPage } from './pages/ComplianceCheckPage';
import { DocumentationPage } from './pages/DocumentationPage';
import { EvaluationPage } from './pages/EvaluationPage';
import { HistoryPage } from './pages/HistoryPage';
import { PolicyLibraryPage } from './pages/PolicyLibraryPage';
import { RagPipelinePage } from './pages/RagPipelinePage';
import type { OverviewResponse, PageId, PipelineTrace } from './types';

interface PrimaryNavItem {
  id: 'compliance_check' | 'policy_library' | 'history';
  path: string;
  label: string;
  Icon: typeof ShieldCheck;
}

const PRIMARY_NAV: PrimaryNavItem[] = [
  {
    id: 'compliance_check',
    path: '/',
    label: 'Check',
    Icon: ShieldCheck,
  },
  {
    id: 'policy_library',
    path: '/policies',
    label: 'Policies',
    Icon: FileText,
  },
  {
    id: 'history',
    path: '/history',
    label: 'History',
    Icon: Clock,
  },
];

const ROUTE_PATHS: Record<PageId, string> = {
  compliance_check: '/',
  policy_library: '/policies',
  history: '/history',
  rag_pipeline: '/pipeline',
  evaluation: '/evaluation',
  documentation: '/docs',
};

function pageFromPathname(pathname: string): PageId {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/policies') return 'policy_library';
  if (clean === '/history') return 'history';
  if (clean === '/pipeline' || clean === '/rag-pipeline') return 'rag_pipeline';
  if (clean === '/evaluation' || clean === '/eval') return 'evaluation';
  if (clean === '/docs' || clean === '/documentation') return 'documentation';
  return 'compliance_check';
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readStoredThemePreference(): ResolvedTheme | null {
  if (typeof window === 'undefined') return null;
  try {
    const saved = localStorage.getItem('pg_theme_mode');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage errors
  }
  return null;
}

function applyResolvedTheme(theme: ResolvedTheme) {
  if (typeof window === 'undefined') return;
  const isDark = theme === 'dark';
  document.documentElement.classList.toggle('dark', isDark);
  document.documentElement.dataset.theme = theme;
}

export default function App() {
  const [activePage, setActivePage] = useState<PageId>(() =>
    pageFromPathname(window.location.pathname)
  );
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [lastTrace, setLastTrace] = useState<PipelineTrace | null>(null);
  const [explicitTheme, setExplicitTheme] = useState<ResolvedTheme | null>(
    readStoredThemePreference
  );
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(getSystemTheme);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const resolvedTheme: ResolvedTheme = explicitTheme ?? systemTheme;

  // Desktop sliding nav indicator measurement
  const desktopNavRef = useRef<HTMLDivElement | null>(null);
  const desktopTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [desktopPill, setDesktopPill] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  // Mobile sliding nav indicator measurement
  const mobileNavRef = useRef<HTMLDivElement | null>(null);
  const mobileTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [mobilePill, setMobilePill] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const isPrimaryPage =
    activePage === 'compliance_check' ||
    activePage === 'policy_library' ||
    activePage === 'history';

  const measureIndicators = useCallback(() => {
    if (!isPrimaryPage) {
      setDesktopPill((p) => ({ ...p, ready: false }));
      setMobilePill((p) => ({ ...p, ready: false }));
      return;
    }

    const desktopBtn = desktopTabRefs.current[activePage];
    const desktopWrap = desktopNavRef.current;
    if (desktopBtn && desktopWrap) {
      const wrapRect = desktopWrap.getBoundingClientRect();
      const btnRect = desktopBtn.getBoundingClientRect();
      if (btnRect.width > 0) {
        setDesktopPill({
          left: btnRect.left - wrapRect.left,
          width: btnRect.width,
          ready: true,
        });
      }
    }

    const mobileBtn = mobileTabRefs.current[activePage];
    const mobileWrap = mobileNavRef.current;
    if (mobileBtn && mobileWrap) {
      const wrapRect = mobileWrap.getBoundingClientRect();
      const btnRect = mobileBtn.getBoundingClientRect();
      if (btnRect.width > 0) {
        setMobilePill({
          left: btnRect.left - wrapRect.left,
          width: btnRect.width,
          ready: true,
        });
      }
    }
  }, [activePage, isPrimaryPage]);

  useLayoutEffect(() => {
    measureIndicators();
  }, [measureIndicators]);

  useEffect(() => {
    const onResize = () => measureIndicators();
    window.addEventListener('resize', onResize);
    let active = true;
    document.fonts?.ready.then(() => {
      if (active) measureIndicators();
    });
    return () => {
      active = false;
      window.removeEventListener('resize', onResize);
    };
  }, [measureIndicators]);

  const pushToast = useCallback((tone: ToastItem['tone'], message: string) => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, tone, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Follow OS theme preference when user hasn't explicitly chosen one
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!media) return;
    const onChange = (e: MediaQueryListEvent) => {
      setSystemTheme(e.matches ? 'dark' : 'light');
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    applyResolvedTheme(resolvedTheme);
  }, [resolvedTheme]);

  const handleToggleTheme = useCallback(() => {
    const next: ResolvedTheme = resolvedTheme === 'dark' ? 'light' : 'dark';
    setExplicitTheme(next);
    applyResolvedTheme(next);
    try {
      localStorage.setItem('pg_theme_mode', next);
    } catch {
      // Ignore storage errors
    }
  }, [resolvedTheme]);

  // Browser history sync (preserves direct URLs like /pipeline, /evaluation, /docs)
  useEffect(() => {
    const onPopState = () => setActivePage(pageFromPathname(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshOverview = useCallback(async () => {
    try {
      const data = await api.getOverview();
      setOverview(data);
    } catch {
      // Keep UI interactive even if backend is temporarily unreachable
    }
  }, []);

  useEffect(() => {
    void refreshOverview();
  }, [refreshOverview]);

  useEffect(() => {
    if (!overview?.isSeeding) return;
    const t = window.setInterval(() => void refreshOverview(), 1500);
    return () => window.clearInterval(t);
  }, [overview?.isSeeding, refreshOverview]);

  const handleNavigate = useCallback((page: PageId) => {
    const targetPath = ROUTE_PATHS[page] ?? '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const mainMaxWidth = isPrimaryPage
    ? activePage === 'compliance_check'
      ? 'max-w-[920px]'
      : 'max-w-[1060px]'
    : 'max-w-[1220px]';

  return (
    <div className="relative min-h-dvh flex flex-col text-[var(--pg-text-primary)] overflow-x-clip">
      <OpeningSequence />

      {/* Three softly blurred environmental colour fields */}
      <div className="pg-ambient-layer" aria-hidden="true">
        <div className="pg-ambient-field pg-ambient-teal" />
        <div className="pg-ambient-field pg-ambient-indigo" />
        <div className="pg-ambient-field pg-ambient-violet" />
      </div>

      {/* Desktop Floating Frosted-Glass Navigation Bar */}
      <header className="sticky top-0 z-40 px-4 sm:px-6 pt-3 sm:pt-4 pointer-events-none">
        <div className="pg-glass-nav pointer-events-auto mx-auto max-w-[1060px] h-14 sm:h-[60px] rounded-2xl px-3.5 sm:px-5 flex items-center justify-between gap-4">
          {/* Brand Zone (left) */}
          <button
            type="button"
            onClick={() => handleNavigate('compliance_check')}
            aria-label="PolicyGuard home"
            className="flex items-center gap-2.5 shrink-0 rounded-xl py-1 px-1 cursor-pointer transition-opacity hover:opacity-85 whitespace-nowrap"
          >
            <BrandMark size={26} className="text-[var(--pg-text-primary)]" />
            <span className="font-display text-[17px] sm:text-[18px] font-semibold tracking-tight text-[var(--pg-text-primary)]">
              PolicyGuard
            </span>
          </button>

          {/* Primary Navigation (centered on desktop — strictly 3 items) */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center justify-center flex-1"
          >
            <div
              ref={desktopNavRef}
              className="relative inline-flex items-center gap-1 rounded-xl p-1 bg-[var(--pg-bg-secondary)]/55 border border-[var(--pg-border-subtle)]"
            >
              {/* Smooth sliding active-page indicator */}
              {desktopPill.ready && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1 bottom-1 left-0 rounded-lg bg-[var(--pg-surface-elevated)] border border-[var(--pg-border-subtle)] shadow-sm transition-transform duration-280 will-change-transform"
                  style={{
                    width: `${desktopPill.width}px`,
                    transform: `translate3d(${desktopPill.left}px, 0, 0)`,
                    transitionTimingFunction: 'var(--ease-liquid)',
                  }}
                />
              )}

              {PRIMARY_NAV.map(({ id, label, Icon }) => {
                const isActive = activePage === id;
                return (
                  <button
                    key={id}
                    ref={(el) => {
                      desktopTabRefs.current[id] = el;
                    }}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleNavigate(id)}
                    className={`relative z-10 inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-[14px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-180 active:scale-[0.98] ${
                      isActive
                        ? 'text-[var(--pg-text-primary)]'
                        : 'text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)]'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 transition-colors duration-180 ${
                        isActive ? 'text-[var(--pg-primary)]' : 'text-[var(--pg-text-muted)]'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Theme Toggle (right) */}
          <div className="flex items-center justify-end shrink-0">
            <ThemeSwitch theme={resolvedTheme} onToggle={handleToggleTheme} />
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main
        className={`relative z-10 flex-1 mx-auto w-full ${mainMaxWidth} px-4 sm:px-6 pt-8 sm:pt-12 pg-main-mobile-pad`}
      >
        <div key={activePage} className="pg-animate-page">
          {activePage === 'compliance_check' && (
            <ComplianceCheckPage
              overview={overview}
              onNavigate={handleNavigate}
              onAssessmentSaved={(trace) => {
                setLastTrace(trace);
                void refreshOverview();
              }}
              onToast={pushToast}
            />
          )}
          {activePage === 'policy_library' && (
            <PolicyLibraryPage
              onChanged={() => void refreshOverview()}
              onToast={pushToast}
            />
          )}
          {activePage === 'history' && (
            <HistoryPage
              onNavigate={handleNavigate}
              onToast={pushToast}
            />
          )}
          {/* Preserved direct-URL technical pages (not shown in primary employee navigation) */}
          {activePage === 'rag_pipeline' && (
            <RagPipelinePage
              overview={overview}
              initialTrace={lastTrace}
              onTraceUpdated={setLastTrace}
            />
          )}
          {activePage === 'evaluation' && (
            <EvaluationPage onToast={pushToast} />
          )}
          {activePage === 'documentation' && (
            <DocumentationPage overview={overview} onToast={pushToast} />
          )}
        </div>
      </main>

      {/* Mobile Floating Bottom Navigation Bar (strictly 3 items + safe area) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 px-4 pt-2 pg-safe-bottom pointer-events-none"
      >
        <div
          ref={mobileNavRef}
          className="pg-glass-nav pointer-events-auto relative mx-auto max-w-sm rounded-2xl p-1.5 grid grid-cols-3 gap-1"
        >
          {mobilePill.ready && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1.5 bottom-1.5 left-0 rounded-xl bg-[var(--pg-accent-soft)] border border-[var(--pg-primary)]/25 transition-transform duration-260 will-change-transform"
              style={{
                width: `${mobilePill.width}px`,
                transform: `translate3d(${mobilePill.left}px, 0, 0)`,
                transitionTimingFunction: 'var(--ease-liquid)',
              }}
            />
          )}

          {PRIMARY_NAV.map(({ id, label, Icon }) => {
            const isActive = activePage === id;
            return (
              <button
                key={id}
                ref={(el) => {
                  mobileTabRefs.current[id] = el;
                }}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => handleNavigate(id)}
                className={`relative z-10 flex flex-col items-center justify-center gap-1 rounded-xl py-2 min-h-[48px] text-[12px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-180 active:scale-[0.97] ${
                  isActive
                    ? 'text-[var(--pg-primary)]'
                    : 'text-[var(--pg-text-secondary)]'
                }`}
              >
                <Icon className="h-[19px] w-[19px] shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
