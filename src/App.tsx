import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Clock,
  FolderOpen,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  X,
} from 'lucide-react';
import { api } from './api/client';
import { BrandMark } from './components/BrandMark';
import { OpeningSequence } from './components/OpeningSequence';
import { ThemeSwitch, type ThemeMode } from './components/ThemeSwitch';
import { ToastStack, type ToastItem } from './components/Toast';
import { ComplianceCheckPage } from './pages/ComplianceCheckPage';
import { DocumentationPage } from './pages/DocumentationPage';
import { EvaluationPage } from './pages/EvaluationPage';
import { HistoryPage } from './pages/HistoryPage';
import { PolicyLibraryPage } from './pages/PolicyLibraryPage';
import { RagPipelinePage } from './pages/RagPipelinePage';
import type { OverviewResponse, PageId, PipelineTrace } from './types';

interface NavEntry {
  id: PageId;
  path: string;
  label: string;
  subtitle: string;
  group: 'workspace' | 'intelligence';
  Icon: typeof ShieldCheck;
}

const NAV_ITEMS: NavEntry[] = [
  {
    id: 'compliance_check',
    path: '/',
    label: 'Compliance Check',
    subtitle: 'Evidence-backed proposal review',
    group: 'workspace',
    Icon: ShieldCheck,
  },
  {
    id: 'policy_library',
    path: '/policies',
    label: 'Policy Library',
    subtitle: 'Manage indexed policy documents',
    group: 'workspace',
    Icon: FolderOpen,
  },
  {
    id: 'history',
    path: '/history',
    label: 'Assessment History',
    subtitle: 'Archive & verifiable audit log',
    group: 'workspace',
    Icon: Clock,
  },
  {
    id: 'rag_pipeline',
    path: '/pipeline',
    label: 'RAG Pipeline',
    subtitle: 'Retrieval & reranking trace',
    group: 'intelligence',
    Icon: Activity,
  },
  {
    id: 'evaluation',
    path: '/evaluation',
    label: 'Evaluation',
    subtitle: 'Frozen 30-case quality suite',
    group: 'intelligence',
    Icon: BarChart3,
  },
  {
    id: 'documentation',
    path: '/docs',
    label: 'Documentation',
    subtitle: 'Architecture & governance reference',
    group: 'intelligence',
    Icon: BookOpen,
  },
];

function pageFromPathname(pathname: string): PageId {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/policies') return 'policy_library';
  if (clean === '/history') return 'history';
  if (clean === '/pipeline' || clean === '/rag-pipeline') return 'rag_pipeline';
  if (clean === '/evaluation' || clean === '/eval') return 'evaluation';
  if (clean === '/docs' || clean === '/documentation') return 'documentation';
  return 'compliance_check';
}

function readInitialThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'system';
  try {
    const saved = localStorage.getItem('pg_theme_mode');
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    const legacy = localStorage.getItem('pg_theme');
    if (legacy === 'light' || legacy === 'dark') return legacy;
  } catch {
    // Ignore storage access errors
  }
  return 'system';
}

function applyThemeMode(mode: ThemeMode) {
  if (typeof window === 'undefined') return;
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const isDark = mode === 'dark' || (mode === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', isDark);
  document.documentElement.dataset.themeMode = mode;
}

export default function App() {
  const [activePage, setActivePage] = useState<PageId>(() =>
    pageFromPathname(window.location.pathname)
  );
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [lastTrace, setLastTrace] = useState<PipelineTrace | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('pg_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [themeMode, setThemeMode] = useState<ThemeMode>(readInitialThemeMode);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((tone: ToastItem['tone'], message: string) => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, tone, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Theme application & system listener
  const handleThemeChange = useCallback((next: ThemeMode) => {
    setThemeMode(next);
    applyThemeMode(next);
    try {
      localStorage.setItem('pg_theme_mode', next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    applyThemeMode(themeMode);
    if (themeMode !== 'system') return;
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!media) return;
    const onChange = () => applyThemeMode('system');
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [themeMode]);

  // Browser history sync
  useEffect(() => {
    const onPopState = () => setActivePage(pageFromPathname(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileMenuOpen]);

  const refreshOverview = useCallback(async () => {
    try {
      const data = await api.getOverview();
      setOverview(data);
    } catch {
      // Keep shell interactive even if backend temporarily unreachable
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
    const item = NAV_ITEMS.find((n) => n.id === page) ?? NAV_ITEMS[0];
    if (window.location.pathname !== item.path) {
      window.history.pushState({}, '', item.path);
    }
    setActivePage(item.id);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('pg_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activePage) ?? NAV_ITEMS[0];
  const workspaceNav = NAV_ITEMS.filter((n) => n.group === 'workspace');
  const intelligenceNav = NAV_ITEMS.filter((n) => n.group === 'intelligence');

  function renderNavList(collapsed: boolean) {
    const renderGroup = (title: string, items: NavEntry[]) => (
      <div className="space-y-1">
        {!collapsed && (
          <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8E9290]">
            {title}
          </div>
        )}
        {items.map(({ id, label, Icon }) => {
          const isActive = activePage === id;
          return (
            <button
              key={id}
              type="button"
              title={collapsed ? label : undefined}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => handleNavigate(id)}
              className={`group relative flex w-full items-center gap-3 rounded-md text-left text-[13.5px] font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#D2B582] ${
                collapsed ? 'justify-center px-2 py-2.5' : 'px-3 py-2.5'
              } ${
                isActive
                  ? 'bg-[#292D30] text-[#F1EFE9]'
                  : 'text-[#B2B4B1] hover:bg-[#222629] hover:text-[#F1EFE9]'
              }`}
            >
              {/* Champagne active rail */}
              <span
                aria-hidden="true"
                className={`absolute left-0 top-2 bottom-2 w-[2.5px] rounded-r bg-[#D2B582] transition-opacity duration-200 ${
                  isActive ? 'opacity-100' : 'opacity-0'
                }`}
              />
              <Icon
                className={`h-[18px] w-[18px] shrink-0 transition-transform duration-150 ${
                  isActive
                    ? 'text-[#D2B582]'
                    : 'text-[#8E9290] group-hover:text-[#D2B582] group-hover:translate-x-[1px]'
                }`}
                aria-hidden="true"
              />
              {!collapsed && <span className="truncate whitespace-nowrap">{label}</span>}
            </button>
          );
        })}
      </div>
    );

    return (
      <div className="space-y-6">
        {renderGroup('Workspace', workspaceNav)}
        <div className="border-t border-white/[0.07] pt-5">
          {renderGroup('Governance & AI', intelligenceNav)}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-[var(--pg-bg)] text-[var(--pg-text-primary)] overflow-x-clip">
      <OpeningSequence />

      {/* Desktop Obsidian Charcoal Sidebar */}
      <aside
        aria-label="Primary navigation"
        className={`hidden lg:flex flex-col shrink-0 bg-[var(--pg-sidebar)] text-[#F1EFE9] border-r border-[var(--pg-sidebar-border)] sticky top-0 h-screen transition-[width] duration-250 ease-out ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[252px]'
        }`}
      >
        {/* Brand header */}
        <div
          className={`flex h-16 items-center border-b border-white/[0.07] ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <button
            type="button"
            onClick={() => handleNavigate('compliance_check')}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-[#D2B582] rounded"
            aria-label="PolicyGuard AI home"
          >
            <BrandMark size={26} className="text-[#F1EFE9]" />
            {!sidebarCollapsed && (
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-serif text-[19px] font-medium tracking-tight text-[#F1EFE9] whitespace-nowrap">
                  PolicyGuard
                </span>
                <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-[#D2B582] border border-[#D2B582]/40 px-1 py-0.5 rounded-[3px]">
                  AI
                </span>
              </div>
            )}
          </button>
        </div>

        {/* Navigation links */}
        <nav className="flex-1 overflow-y-auto px-3 py-5">{renderNavList(sidebarCollapsed)}</nav>

        {/* Bottom metadata & collapse control */}
        <div className="border-t border-white/[0.07] p-3 space-y-2.5">
          {!sidebarCollapsed && (
            <div className="px-2 space-y-1.5">
              <div className="flex items-center gap-2 text-[11px] text-[#B2B4B1]">
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                    overview?.config.geminiConfigured ? 'bg-[#8CC3AE]' : 'bg-[#E8C078]'
                  }`}
                />
                <span className="truncate">
                  {overview?.config.geminiConfigured
                    ? 'Private demo · Ready'
                    : 'Private demo · Setup needed'}
                </span>
              </div>
              <p className="text-[11px] text-[#7D817F] italic font-serif">
                Clarity before every decision.
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-xs font-medium text-[#B2B4B1] hover:bg-[#222629] hover:text-[#F1EFE9] transition-colors cursor-pointer ${
              sidebarCollapsed ? 'justify-center' : ''
            }`}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
                <span>Collapse sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          className="lg:hidden fixed inset-0 z-[70] flex"
        >
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-[272px] max-w-[85vw] flex-col bg-[var(--pg-sidebar)] text-[#F1EFE9] shadow-2xl h-full">
            <div className="flex h-16 items-center justify-between px-4 border-b border-white/[0.07]">
              <div className="flex items-center gap-2.5">
                <BrandMark size={25} className="text-[#F1EFE9]" />
                <span className="font-serif text-[19px] font-medium text-[#F1EFE9]">
                  PolicyGuard
                </span>
                <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-[#D2B582] border border-[#D2B582]/40 px-1 py-0.5 rounded-[3px]">
                  AI
                </span>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[#B2B4B1] hover:bg-[#222629] hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-5">{renderNavList(false)}</nav>
            <div className="border-t border-white/[0.07] px-5 py-4 text-[11px] text-[#7D817F] italic font-serif">
              Clarity before every decision.
            </div>
          </aside>
        </div>
      )}

      {/* Right Column: Top Utility Bar + Workspace Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="pg-glass-bar sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] text-[var(--pg-text-primary)] shrink-0 cursor-pointer"
            >
              <Menu className="h-4.5 w-4.5" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-2 min-w-0 text-xs sm:text-[13px]">
              <span className="hidden sm:inline text-[var(--pg-text-secondary)] whitespace-nowrap">
                PolicyGuard
              </span>
              <span className="hidden sm:inline text-[var(--pg-border)]" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-[var(--pg-text-primary)] truncate">
                {activeNav.label}
              </span>
              <span className="hidden md:inline text-[var(--pg-text-muted)] truncate">
                · {activeNav.subtitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {overview && (
              <div className="hidden sm:flex items-center gap-2 rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] px-2.5 py-1 text-[11px] font-mono tabular-nums text-[var(--pg-text-secondary)] whitespace-nowrap">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor: overview.consistency.ok
                      ? 'var(--pg-compliant)'
                      : 'var(--pg-approval)',
                  }}
                />
                <span>{overview.policyCount} policies</span>
                <span className="text-[var(--pg-border)]" aria-hidden="true">
                  |
                </span>
                <span>{overview.assessmentCount} checks</span>
              </div>
            )}
            <ThemeSwitch mode={themeMode} onChange={handleThemeChange} />
          </div>
        </header>

        <main className="flex-1 mx-auto w-full max-w-[1220px] px-4 sm:px-6 lg:px-8 py-7 sm:py-9">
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
              <HistoryPage onToast={pushToast} />
            )}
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
      </div>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
