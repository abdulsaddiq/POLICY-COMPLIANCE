import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  FileText,
  Home,
  Loader2,
  LogOut,
  Settings,
  ShieldCheck,
  UserCog,
} from 'lucide-react';
import { api, setUnauthorizedHandler } from './api/client';
import { AccountModal } from './components/AccountModal';
import { AmbientCursor } from './components/AmbientCursor';
import { AuthPage } from './components/AuthPage';
import { BrandMark } from './components/BrandMark';
import { MaterialRipple } from './components/MaterialRipple';
import { OpeningSequence } from './components/OpeningSequence';
import { PdfViewerModal } from './components/PdfViewerModal';
import { SilverMistBackdrop } from './components/SilverMistBackdrop';
import { ThemeStudio } from './components/ThemeSwitch';
import { ToastStack, type ToastItem } from './components/Toast';
import {
  applyThemePreferencesToDom,
  readInitialThemePreferences,
  runThemeTransition,
  type ThemePreferences,
} from './lib/themePreferences';
import { ComplianceCheckPage } from './pages/ComplianceCheckPage';
import { DocumentationPage } from './pages/DocumentationPage';
import { EvaluationPage } from './pages/EvaluationPage';
import { HistoryPage } from './pages/HistoryPage';
import { PolicyLibraryPage } from './pages/PolicyLibraryPage';
import { RagPipelinePage } from './pages/RagPipelinePage';
import silvermistBackdrop from './assets/images/silvermist_backdrop_1798053846051.jpg';
import type {
  AssessmentRecord,
  AuthUser,
  OverviewResponse,
  PageId,
  PipelineTrace,
  PolicyDocument,
} from './types';

interface PrimaryNavItem {
  id: 'compliance_check' | 'policy_library' | 'history';
  path: string;
  label: string;
  Icon: typeof Home;
}

const PRIMARY_NAV: PrimaryNavItem[] = [
  { id: 'compliance_check', path: '/', label: 'Check', Icon: Home },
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

export default function App() {
  const [activePage, setActivePage] = useState<PageId>(() =>
    pageFromPathname(window.location.pathname)
  );
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [recentAssessments, setRecentAssessments] = useState<AssessmentRecord[]>([]);
  const [lastTrace, setLastTrace] = useState<PipelineTrace | null>(null);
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
  const [sidebarMenuOpen, setSidebarMenuOpen] = useState<boolean>(false);
  const [accountModalOpen, setAccountModalOpen] = useState<boolean>(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const sidebarMenuRef = useRef<HTMLDivElement | null>(null);

  const isPrimaryPage =
    activePage === 'compliance_check' ||
    activePage === 'policy_library' ||
    activePage === 'history';

  // Interactive Google Material You theme preferences (5 palettes × Light/Dark + surface + cursor glow)
  const [themePrefs, setThemePrefs] = useState<ThemePreferences>(() =>
    readInitialThemePreferences()
  );

  useEffect(() => {
    applyThemePreferencesToDom(themePrefs);
  }, [themePrefs]);

  const updateThemePrefs = useCallback(
    (patch: Partial<ThemePreferences>, origin?: { x: number; y: number }) => {
      const shouldReveal = patch.mode !== undefined || patch.palette !== undefined;
      if (shouldReveal) {
        runThemeTransition(() => {
          setThemePrefs((prev) => {
            const next = { ...prev, ...patch };
            applyThemePreferencesToDom(next);
            return next;
          });
        }, origin);
      } else {
        setThemePrefs((prev) => {
          const next = { ...prev, ...patch };
          applyThemePreferencesToDom(next);
          return next;
        });
      }
    },
    []
  );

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
    const onPopState = () => setActivePage(pageFromPathname(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshWorkspaceData = useCallback(async () => {
    try {
      const [ovData, histData] = await Promise.all([
        api.getOverview(),
        api.listHistory({}),
      ]);
      setOverview(ovData);
      setRecentAssessments(histData.assessments);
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
      setRecentAssessments([]);
      setViewerTarget(null);
      setAccountMenuOpen(false);
      setSidebarMenuOpen(false);
      setAccountModalOpen(false);
    });
    return () => setUnauthorizedHandler(null);
  }, [pushToast]);

  // Close menus on outside click / Escape
  useEffect(() => {
    if (!accountMenuOpen && !sidebarMenuOpen) return;
    const onPointer = (e: MouseEvent) => {
      const target = e.target as Node;
      if (accountMenuRef.current && !accountMenuRef.current.contains(target)) {
        setAccountMenuOpen(false);
      }
      if (sidebarMenuRef.current && !sidebarMenuRef.current.contains(target)) {
        setSidebarMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAccountMenuOpen(false);
        setSidebarMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [accountMenuOpen, sidebarMenuOpen]);

  useEffect(() => {
    if (!currentUser) return;
    void refreshWorkspaceData();
  }, [currentUser, refreshWorkspaceData]);

  useEffect(() => {
    if (!currentUser || !overview?.isSeeding) return;
    const t = window.setInterval(() => void refreshWorkspaceData(), 1500);
    return () => window.clearInterval(t);
  }, [currentUser, overview?.isSeeding, refreshWorkspaceData]);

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
    setSidebarMenuOpen(false);
    await api.logout();
    setCurrentUser(null);
    setOverview(null);
    setRecentAssessments([]);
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

  if (authLoading) {
    return (
      <div className="relative min-h-dvh flex items-center justify-center text-[var(--pg-text-primary)]">
        <SilverMistBackdrop />
        <div className="pg-glass-panel relative z-10 rounded-[20px] px-8 py-7 flex flex-col items-center gap-3.5">
          <BrandMark size={38} className="text-[var(--pg-text-primary)]" />
          <div className="flex items-center gap-2 text-[14px] font-medium text-[var(--pg-text-secondary)]">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--pg-primary)]" aria-hidden="true" />
            <span>Opening PolicyGuard…</span>
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <MaterialRipple />
        <AmbientCursor enabled={themePrefs.cursorFx} />
        <AuthPage
          hasUsers={hasUsers}
          themePrefs={themePrefs}
          onUpdateThemePrefs={updateThemePrefs}
          onAuthenticated={handleAuthenticated}
        />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const userInitials =
    currentUser.fullName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'PG';
  const userFirstName = currentUser.fullName.split(/\s+/)[0] || currentUser.fullName;

  const mainContainerClass = isPrimaryPage
    ? 'max-w-[1220px]'
    : 'max-w-[1260px]';

  return (
    <div className="relative min-h-dvh flex text-[var(--pg-text-primary)] overflow-x-clip">
      <div className="pg-google-bar fixed top-0 inset-x-0 z-50 pointer-events-none" aria-hidden="true" />
      <MaterialRipple />
      <AmbientCursor enabled={themePrefs.cursorFx} />
      <OpeningSequence />
      <SilverMistBackdrop />

      {/* DESKTOP FROSTED-GLASS SIDEBAR */}
      <aside
        aria-label="Workspace navigation"
        className="pg-glass-sidebar hidden lg:flex lg:flex-col lg:justify-between lg:w-[236px] xl:w-[248px] shrink-0 sticky top-0 h-dvh z-30 px-4 py-6"
      >
        <div className="space-y-8">
          {/* Brand Lockup */}
          <button
            type="button"
            onClick={() => handleNavigate('compliance_check')}
            aria-label="PolicyGuard home"
            className="flex items-center gap-2.5 px-2.5 py-1 rounded-xl text-left cursor-pointer whitespace-nowrap hover:opacity-90 transition-opacity"
          >
            <BrandMark size={30} className="text-[var(--pg-text-primary)]" />
            <span className="font-display text-[19px] font-semibold tracking-[-0.02em] text-[var(--pg-text-primary)]">
              PolicyGuard
            </span>
          </button>

          {/* Primary Navigation (Check, Policies, History) */}
          <nav aria-label="Primary navigation" className="space-y-1.5">
            {PRIMARY_NAV.map(({ id, label, Icon }) => {
              const isActive = activePage === id;
              const badgeCount =
                id === 'policy_library' && overview && overview.policyCount > 0
                  ? overview.policyCount
                  : null;

              return (
                <button
                  key={id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => handleNavigate(id)}
                  className={`pg-btn w-full flex items-center justify-between gap-2.5 rounded-full px-4 py-2.5 min-h-[44px] text-[14px] font-medium whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'pg-glass-active font-semibold'
                      : 'text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)] hover:bg-[var(--pg-hover-wash)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-3 min-w-0">
                    <Icon
                      className={`h-[18px] w-[18px] shrink-0 ${
                        isActive ? 'text-[var(--pg-tonal-fg)]' : 'text-[var(--pg-silver-soft)]'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{label}</span>
                  </span>

                  {badgeCount !== null && (
                    <span
                      className="rounded-full px-2 py-0.5 text-[11px] font-mono leading-none tabular-nums"
                      style={{
                        backgroundColor: isActive ? 'var(--pg-card)' : 'var(--pg-chip-bg)',
                        color: isActive ? 'var(--pg-text-primary)' : 'var(--pg-text-secondary)',
                      }}
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Theme-Adaptive Workspace Feature Card */}
          <div
            className="relative overflow-hidden rounded-[22px] border border-[var(--pg-border)] p-4 min-h-[138px] flex flex-col justify-between shadow-[var(--pg-shadow-glass)]"
            style={{ backgroundColor: 'var(--pg-media-bg)' }}
          >
            <img
              src={silvermistBackdrop}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-30 mix-blend-screen"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{ background: 'var(--pg-media-feature-scrim)' }}
            />
            <div className="relative z-10 flex items-start gap-2.5">
              <ShieldCheck
                className="h-4.5 w-4.5 text-white shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p className="text-[13.5px] font-semibold leading-[1.42] text-white">
                Stay compliant.
                <br />
                Work smarter.
              </p>
            </div>
            <p className="relative z-10 text-[12px] leading-[1.45] text-white/80">
              Verified quotes from your policy library.
            </p>
          </div>
        </div>

        {/* Bottom User Profile & Settings */}
        <div className="space-y-1.5 pt-4 border-t border-[var(--pg-divider)]" ref={sidebarMenuRef}>
          <div className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={sidebarMenuOpen}
              onClick={() => setSidebarMenuOpen((v) => !v)}
              className="w-full flex items-center justify-between gap-2.5 rounded-[12px] px-2 py-2 hover:bg-[var(--pg-hover-wash)] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="flex h-8.5 w-8.5 items-center justify-center rounded-full bg-[var(--pg-avatar-bg)] border border-[var(--pg-avatar-border)] text-[12px] font-semibold text-[var(--pg-avatar-fg)] shrink-0">
                  {userInitials}
                </span>
                <span className="text-[13.5px] font-medium text-[var(--pg-text-primary)] truncate">
                  {currentUser.fullName}
                </span>
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-[var(--pg-text-muted)] shrink-0 transition-transform duration-160 ${
                  sidebarMenuOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {sidebarMenuOpen && (
              <div
                role="menu"
                className="pg-glass-modal pg-animate-dropdown absolute bottom-[calc(100%+8px)] left-0 right-0 rounded-[14px] p-1.5 z-50"
              >
                <div className="px-2.5 py-2 border-b border-[var(--pg-divider)]">
                  <p className="text-[12px] text-[var(--pg-text-secondary)] truncate">
                    {currentUser.email || currentUser.phone}
                  </p>
                </div>
                <div className="pt-1 space-y-0.5">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setSidebarMenuOpen(false);
                      setAccountModalOpen(true);
                    }}
                    className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium text-[var(--pg-text-primary)] hover:bg-[var(--pg-hover-wash)] cursor-pointer transition-colors"
                  >
                    <UserCog className="h-4 w-4 text-[var(--pg-primary)]" aria-hidden="true" />
                    <span>Manage account</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleLogout()}
                    className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium text-[var(--pg-non-compliant)] hover:bg-[var(--pg-non-compliant-bg)] cursor-pointer transition-colors"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setAccountModalOpen(true)}
            className="w-full flex items-center gap-2.5 rounded-[12px] px-2.5 py-2 text-[13.5px] font-medium text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)] hover:bg-[var(--pg-hover-wash)] transition-colors cursor-pointer"
          >
            <Settings className="h-4 w-4 text-[var(--pg-silver-soft)]" aria-hidden="true" />
            <span>Settings</span>
          </button>
        </div>
      </aside>

      {/* RIGHT WORKSPACE COLUMN */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        {/* Mobile Compact Header + Desktop Minimal Account Bar */}
        <header className="sticky top-0 z-30 px-4 sm:px-6 lg:px-10 pt-3 lg:pt-5 pb-2">
          <div className={`mx-auto w-full ${mainContainerClass} flex items-center justify-between gap-4`}>
            {/* Mobile Brand Mark */}
            <button
              type="button"
              onClick={() => handleNavigate('compliance_check')}
              className="lg:hidden pg-glass-nav inline-flex items-center gap-2 rounded-[14px] px-3 py-2 cursor-pointer whitespace-nowrap"
            >
              <BrandMark size={24} className="text-[var(--pg-text-primary)]" />
              <span className="font-display text-[16px] font-semibold tracking-[-0.015em] text-[var(--pg-text-primary)]">
                PolicyGuard
              </span>
            </button>

            <div className="hidden lg:block" />

            {/* Right Header Controls: Theme Studio + Quick Mode + Google-style Account Ring */}
            <div className="flex items-center gap-2 shrink-0">
              <ThemeStudio prefs={themePrefs} onUpdate={updateThemePrefs} />

              <div className="relative shrink-0" ref={accountMenuRef}>
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={accountMenuOpen}
                  aria-label={`Account menu for ${currentUser.fullName}`}
                  onClick={() => setAccountMenuOpen((open) => !open)}
                  className="pg-btn inline-flex items-center gap-1.5 rounded-full p-0.5 pr-2 border border-[var(--pg-border)] bg-[var(--pg-surface)] hover:bg-[var(--pg-surface-elevated)] cursor-pointer"
                >
                  <span className="pg-google-ring inline-flex">
                    <span className="pg-google-ring-inner flex h-7.5 w-7.5 items-center justify-center bg-[var(--pg-avatar-bg)] text-[11px] font-semibold text-[var(--pg-avatar-fg)]">
                      {userInitials}
                    </span>
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-[var(--pg-text-secondary)] transition-transform duration-160 ${
                      accountMenuOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {accountMenuOpen && (
                  <div
                    role="menu"
                    className="pg-glass-modal pg-animate-dropdown absolute right-0 mt-2 w-60 rounded-[16px] p-2 z-50"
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
                        className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13.5px] font-medium text-[var(--pg-text-primary)] hover:bg-[var(--pg-hover-wash)] cursor-pointer transition-colors"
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

        {/* Main Content Viewport */}
        <main className="flex-1 w-full px-4 sm:px-6 lg:px-10 pt-2 sm:pt-4 pg-main-mobile-pad">
          <div className={`mx-auto w-full ${mainContainerClass}`}>
            <div key={activePage} className="pg-animate-page">
              {activePage === 'compliance_check' && (
                <ComplianceCheckPage
                  overview={overview}
                  recentAssessments={recentAssessments}
                  userFirstName={userFirstName}
                  prefillProposal={prefillProposal}
                  onPrefillConsumed={() => setPrefillProposal('')}
                  onNavigate={handleNavigate}
                  onOpenPolicyByName={(name, page) => void handleOpenPdfByCitation(name, page)}
                  onPoliciesChanged={() => void refreshWorkspaceData()}
                  onAssessmentSaved={(trace) => {
                    setLastTrace(trace);
                    void refreshWorkspaceData();
                  }}
                  onToast={pushToast}
                />
              )}
              {activePage === 'policy_library' && (
                <PolicyLibraryPage
                  isSeeding={Boolean(overview?.isSeeding)}
                  onChanged={() => void refreshWorkspaceData()}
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
          </div>
        </main>
      </div>

      {/* Mobile Floating Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 px-4 pt-2 pg-safe-bottom pointer-events-none"
      >
        <div className="pg-glass-nav pointer-events-auto mx-auto max-w-sm rounded-[26px] p-1.5 grid grid-cols-3 gap-1">
          {PRIMARY_NAV.map(({ id, label, Icon }) => {
            const isActive = activePage === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => handleNavigate(id)}
                className={`flex flex-col items-center justify-center gap-1 rounded-full py-2 min-h-[48px] text-[12px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  isActive
                    ? 'pg-glass-active font-semibold'
                    : 'text-[var(--pg-text-secondary)]'
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 ${
                    isActive ? 'text-[var(--pg-tonal-fg)]' : 'text-[var(--pg-silver-soft)]'
                  }`}
                  aria-hidden="true"
                />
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
