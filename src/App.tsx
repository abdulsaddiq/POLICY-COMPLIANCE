import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Clock, FileText, Loader2, LogOut, ShieldCheck, UserCog } from 'lucide-react';
import { api, setUnauthorizedHandler } from './api/client';
import { AccountModal } from './components/AccountModal';
import { AuthPage } from './components/AuthPage';
import { BrandMark } from './components/BrandMark';
import { OpeningSequence } from './components/OpeningSequence';
import { PdfViewerModal } from './components/PdfViewerModal';
import { ThemeSwitch, type ResolvedTheme } from './components/ThemeSwitch';
import { ToastStack, type ToastItem } from './components/Toast';
import { ComplianceCheckPage } from './pages/ComplianceCheckPage';
import { DocumentationPage } from './pages/DocumentationPage';
import { EvaluationPage } from './pages/EvaluationPage';
import { HistoryPage } from './pages/HistoryPage';
import { PolicyLibraryPage } from './pages/PolicyLibraryPage';
import { RagPipelinePage } from './pages/RagPipelinePage';
import type { AuthUser, OverviewResponse, PageId, PipelineTrace, PolicyDocument } from './types';

interface PrimaryNavItem {
  id: 'compliance_check' | 'policy_library' | 'history';
  path: string;
  label: string;
  Icon: typeof ShieldCheck;
}

const PRIMARY_NAV: PrimaryNavItem[] = [
  { id: 'compliance_check', path: '/', label: 'Check', Icon: ShieldCheck },
  { id: 'policy_library', path: '/policies', label: 'Policies', Icon: FileText },
  { id: 'history', path: '/history', label: 'History', Icon: Clock },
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
  const [viewerTarget, setViewerTarget] = useState<{
    doc: PolicyDocument;
    page: number;
  } | null>(null);
  const [prefillProposal, setPrefillProposal] = useState<string>('');

  // Authentication state
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [hasUsers, setHasUsers] = useState<boolean>(true);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [accountMenuOpen, setAccountMenuOpen] = useState<boolean>(false);
  const [accountModalOpen, setAccountModalOpen] = useState<boolean>(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  const resolvedTheme: ResolvedTheme = explicitTheme ?? systemTheme;

  const desktopNavRef = useRef<HTMLDivElement | null>(null);
  const desktopTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [desktopPill, setDesktopPill] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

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
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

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
    pushToast('info', next === 'dark' ? 'Warm Espresso theme active' : 'Paper & Ink theme active');
  }, [resolvedTheme, pushToast]);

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

  // Check existing session on startup
  useEffect(() => {
    let active = true;
    api
      .authMe()
      .then((res) => {
        if (!active) return;
        setHasUsers(res.hasUsers);
        setCurrentUser(res.user);
      })
      .catch(() => {
        if (!active) return;
        setCurrentUser(null);
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Handle mid-session expiration gracefully
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setCurrentUser((prev) => {
        if (prev) {
          pushToast('info', 'Your session expired. Please sign in again.');
        }
        return null;
      });
      setOverview(null);
      setViewerTarget(null);
      setAccountMenuOpen(false);
      setAccountModalOpen(false);
    });
    return () => setUnauthorizedHandler(null);
  }, [pushToast]);

  // Close account dropdown on outside click / Escape
  useEffect(() => {
    if (!accountMenuOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [accountMenuOpen]);

  useEffect(() => {
    if (!currentUser) return;
    void refreshOverview();
  }, [currentUser, refreshOverview]);

  useEffect(() => {
    if (!currentUser || !overview?.isSeeding) return;
    const t = window.setInterval(() => void refreshOverview(), 1500);
    return () => window.clearInterval(t);
  }, [currentUser, overview?.isSeeding, refreshOverview]);

  const handleAuthenticated = useCallback(
    (user: AuthUser, isNewAccount: boolean) => {
      setCurrentUser(user);
      setHasUsers(true);
      const first = user.fullName.split(/\s+/)[0] || user.fullName;
      pushToast('success', isNewAccount ? `Welcome to PolicyGuard, ${first}!` : `Welcome back, ${first}.`);
    },
    [pushToast]
  );

  const handleLogout = useCallback(async () => {
    setAccountMenuOpen(false);
    await api.logout();
    setCurrentUser(null);
    setOverview(null);
    setLastTrace(null);
    setViewerTarget(null);
    setPrefillProposal('');
    pushToast('info', 'Signed out safely.');
  }, [pushToast]);

  const handleNavigate = useCallback((page: PageId) => {
    const targetPath = ROUTE_PATHS[page] ?? '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleOpenPdfByDoc = useCallback((doc: PolicyDocument, page = 1) => {
    setViewerTarget({ doc, page });
  }, []);

  const handleOpenPdfByCitation = useCallback(
    async (documentName: string, page = 1) => {
      try {
        const res = await api.listPolicies();
        const match = res.documents.find(
          (d) =>
            d.filename.toLowerCase() === documentName.toLowerCase() ||
            d.title.toLowerCase() === documentName.toLowerCase() ||
            d.filename.toLowerCase().includes(documentName.toLowerCase().replace(/\.pdf$/i, ''))
        );
        if (match) {
          setViewerTarget({ doc: match, page });
        } else {
          pushToast('info', 'This policy is no longer in your library.');
        }
      } catch {
        pushToast('error', "Couldn't open this policy PDF right now.");
      }
    },
    [pushToast]
  );

  const handleAskAboutDoc = useCallback(
    (doc: PolicyDocument) => {
      const cleanTitle = doc.title.replace(/^SAMPLE\s+/i, '');
      setPrefillProposal(`What are the key rules and approval limits in the ${cleanTitle}?`);
      setViewerTarget(null);
      handleNavigate('compliance_check');
    },
    [handleNavigate]
  );

  const mainMaxWidth = isPrimaryPage
    ? activePage === 'compliance_check'
      ? 'max-w-[920px]'
      : 'max-w-[1120px]'
    : 'max-w-[1220px]';

  if (authLoading) {
    return (
      <div className="relative min-h-dvh flex items-center justify-center text-[var(--pg-text-primary)]">
        <div className="pg-paper-canvas" aria-hidden="true" />
        <div className="pg-glass-panel relative z-10 rounded-3xl px-8 py-7 flex flex-col items-center gap-3.5">
          <BrandMark size={38} className="text-[var(--pg-text-primary)]" />
          <div className="flex items-center gap-2 text-[14px] font-medium text-[var(--pg-text-secondary)]">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--pg-accent)]" aria-hidden="true" />
            <span>Opening PolicyGuard…</span>
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <AuthPage
          hasUsers={hasUsers}
          theme={resolvedTheme}
          onToggleTheme={handleToggleTheme}
          onAuthenticated={handleAuthenticated}
        />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const userInitials = currentUser.fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'PG';
  const userFirstName = currentUser.fullName.split(/\s+/)[0] || currentUser.fullName;

  return (
    <div className="relative min-h-dvh flex flex-col text-[var(--pg-text-primary)] overflow-x-clip">
      <OpeningSequence />

      {/* Warm sunlit organic wash + delicate paper dot canvas */}
      <div className="pg-paper-canvas" aria-hidden="true" />

      {/* Desktop Floating Paper Navigation Bar */}
      <header className="sticky top-0 z-40 px-4 sm:px-6 pt-3 sm:pt-4 pointer-events-none">
        <div className="pg-glass-nav pointer-events-auto mx-auto max-w-[1120px] h-14 sm:h-[62px] rounded-2xl px-3.5 sm:px-5 flex items-center justify-between gap-4">
          {/* Brand Zone */}
          <button
            type="button"
            onClick={() => handleNavigate('compliance_check')}
            aria-label="PolicyGuard home"
            className="pg-btn group flex items-center gap-2.5 shrink-0 rounded-xl py-1 px-1.5 cursor-pointer whitespace-nowrap"
          >
            <BrandMark
              size={28}
              className="text-[var(--pg-text-primary)] transition-transform duration-240 group-hover:rotate-[-4deg] group-hover:scale-105"
            />
            <span className="font-display text-[18px] sm:text-[19px] font-semibold tracking-[-0.015em] text-[var(--pg-text-primary)]">
              PolicyGuard
            </span>
          </button>

          {/* Primary Navigation (strictly 3 items with spring sliding indicator) */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center justify-center flex-1"
          >
            <div
              ref={desktopNavRef}
              className="relative inline-flex items-center gap-1 rounded-xl p-1 bg-[color-mix(in_srgb,var(--pg-text-primary)_5%,transparent)] border border-[var(--pg-border-subtle)] backdrop-blur-md"
            >
              {desktopPill.ready && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1 bottom-1 left-0 rounded-lg pg-glass-strong border border-[var(--pg-border-strong)] shadow-xs transition-transform duration-320 will-change-transform"
                  style={{
                    width: `${desktopPill.width}px`,
                    transform: `translate3d(${desktopPill.left}px, 0, 0)`,
                    transitionTimingFunction: 'var(--ease-spring)',
                  }}
                />
              )}

              {PRIMARY_NAV.map(({ id, label, Icon }) => {
                const isActive = activePage === id;
                const badgeCount =
                  id === 'policy_library' && overview && overview.policyCount > 0
                    ? overview.policyCount
                    : null;

                return (
                  <button
                    key={id}
                    ref={(el) => {
                      desktopTabRefs.current[id] = el;
                    }}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleNavigate(id)}
                    className={`pg-tap-ring relative z-10 inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-[14px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-180 active:scale-[0.95] ${
                      isActive
                        ? 'text-[var(--pg-text-primary)]'
                        : 'text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)]'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 transition-colors duration-180 ${
                        isActive ? 'text-[var(--pg-accent)]' : 'text-[var(--pg-text-muted)]'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{label}</span>
                    {badgeCount !== null && (
                      <span
                        className="rounded-md px-1.5 py-0.5 text-[11px] font-mono leading-none tabular-nums"
                        style={{
                          backgroundColor: isActive
                            ? 'var(--pg-accent-soft)'
                            : 'var(--pg-border-subtle)',
                          color: isActive ? 'var(--pg-accent-dark)' : 'var(--pg-text-secondary)',
                        }}
                      >
                        {badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Theme Toggle & Account Avatar Menu */}
          <div className="flex items-center justify-end gap-2 shrink-0">
            <ThemeSwitch theme={resolvedTheme} onToggle={handleToggleTheme} />

            <div className="relative" ref={accountMenuRef}>
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={accountMenuOpen}
                aria-label={`Account menu for ${currentUser.fullName}`}
                onClick={() => setAccountMenuOpen((open) => !open)}
                className="pg-btn flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl text-[13px] font-semibold text-[#FFF9F4] shadow-sm cursor-pointer border border-white/35"
                style={{
                  background: 'linear-gradient(155deg, #D96B4F 0%, #B44932 100%)',
                  boxShadow:
                    'inset 0 1px 0 rgba(255, 248, 240, 0.45), 0 4px 12px -4px rgba(180, 73, 50, 0.42)',
                }}
              >
                {userInitials}
              </button>

              {accountMenuOpen && (
                <div
                  role="menu"
                  className="pg-glass-modal pg-animate-dropdown absolute right-0 mt-2.5 w-64 rounded-2xl p-2 z-50"
                >
                  <div className="px-3 py-2.5 border-b border-[var(--pg-divider)] space-y-0.5">
                    <p className="text-[14px] font-semibold text-[var(--pg-text-primary)] truncate">
                      {currentUser.fullName}
                    </p>
                    <p className="text-[12px] text-[var(--pg-text-secondary)] truncate">
                      {currentUser.email || currentUser.phone}
                    </p>
                    {currentUser.organization && (
                      <p className="text-[11.5px] text-[var(--pg-text-muted)] truncate">
                        {currentUser.organization}
                      </p>
                    )}
                  </div>

                  <div className="pt-1.5 space-y-0.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setAccountModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13.5px] font-medium text-[var(--pg-text-primary)] hover:bg-[var(--pg-bg-secondary)]/80 cursor-pointer transition-colors"
                    >
                      <UserCog className="h-4 w-4 text-[var(--pg-primary)]" aria-hidden="true" />
                      <span>Manage account</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleLogout()}
                      className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13.5px] font-medium text-[var(--pg-non-compliant)] hover:bg-[var(--pg-non-compliant-bg)] cursor-pointer transition-colors"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      <span>Sign out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Area (no z-index trap for fixed modals) */}
      <main
        className={`relative flex-1 mx-auto w-full ${mainMaxWidth} px-4 sm:px-6 pt-8 sm:pt-11 pg-main-mobile-pad`}
      >
        <div key={activePage} className="pg-animate-page">
          {activePage === 'compliance_check' && (
            <ComplianceCheckPage
              overview={overview}
              userFirstName={userFirstName}
              prefillProposal={prefillProposal}
              onPrefillConsumed={() => setPrefillProposal('')}
              onNavigate={handleNavigate}
              onOpenPolicyByName={(name, page) => void handleOpenPdfByCitation(name, page)}
              onAssessmentSaved={(trace) => {
                setLastTrace(trace);
                void refreshOverview();
              }}
              onToast={pushToast}
            />
          )}
          {activePage === 'policy_library' && (
            <PolicyLibraryPage
              isSeeding={Boolean(overview?.isSeeding)}
              onChanged={() => void refreshOverview()}
              onViewPdf={(doc) => handleOpenPdfByDoc(doc, 1)}
              onAskAbout={handleAskAboutDoc}
              onToast={pushToast}
            />
          )}
          {activePage === 'history' && (
            <HistoryPage
              onNavigate={handleNavigate}
              onOpenPolicyByName={(name, page) => void handleOpenPdfByCitation(name, page)}
              onToast={pushToast}
            />
          )}
          {/* Preserved direct-URL technical pages */}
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

      {/* Mobile Floating Bottom Navigation Bar */}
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
              className="pointer-events-none absolute top-1.5 bottom-1.5 left-0 rounded-xl bg-[var(--pg-accent-soft)] border border-[var(--pg-accent)]/30 transition-transform duration-300 will-change-transform"
              style={{
                width: `${mobilePill.width}px`,
                transform: `translate3d(${mobilePill.left}px, 0, 0)`,
                transitionTimingFunction: 'var(--ease-spring)',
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
                className={`pg-tap-ring relative z-10 flex flex-col items-center justify-center gap-1 rounded-xl py-2 min-h-[48px] text-[12px] font-semibold whitespace-nowrap cursor-pointer transition-colors duration-180 active:scale-[0.94] ${
                  isActive
                    ? 'text-[var(--pg-accent-dark)]'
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

      {/* Global Interactive PDF Viewer Modal */}
      {viewerTarget && (
        <PdfViewerModal
          document={viewerTarget.doc}
          initialPage={viewerTarget.page}
          onClose={() => setViewerTarget(null)}
          onAskAbout={handleAskAboutDoc}
          onToast={pushToast}
        />
      )}

      {/* Account Settings Modal */}
      {accountModalOpen && (
        <AccountModal
          user={currentUser}
          onClose={() => setAccountModalOpen(false)}
          onUserUpdated={(updated) => setCurrentUser(updated)}
          onToast={pushToast}
        />
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
