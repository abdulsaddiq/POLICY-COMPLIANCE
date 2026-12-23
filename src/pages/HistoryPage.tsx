import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Eye,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import {
  HighlightedQuoteText,
  VerdictIndicator,
  VerdictSeal,
  verdictTokens,
} from '../components/VerdictBadge';
import type { AssessmentRecord, PageId } from '../types';

const VERDICT_OPTIONS = [
  { value: '', label: 'All verdicts' },
  { value: 'Compliant', label: 'Compliant' },
  { value: 'Non-Compliant', label: 'Non-Compliant' },
  { value: 'Requires Approval', label: 'Requires Approval' },
];

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function getDateGroupLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Earlier';

  const now = new Date();
  const diffDays = Math.round((startOfDay(now) - startOfDay(d)) / (24 * 60 * 60 * 1000));
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';

  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function HistoryPage({
  onNavigate,
  onOpenPolicyByName,
  onToast,
}: {
  onNavigate: (page: PageId) => void;
  onOpenPolicyByName: (documentName: string, page: number) => void;
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [records, setRecords] = useState<AssessmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [verdictFilter, setVerdictFilter] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [selected, setSelected] = useState<AssessmentRecord | null>(null);
  const [evidenceExpanded, setEvidenceExpanded] = useState(true);

  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const closePanelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await api.listHistory({
          search: search.trim() || undefined,
          verdict: verdictFilter || undefined,
        });
        if (!cancelled) {
          setRecords(data.assessments);
        }
      } catch {
        if (!cancelled) {
          const msg = "We couldn't load your history right now. Please try again.";
          setError(msg);
          onToast('error', msg);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search, verdictFilter, onToast]);

  // Close verdict dropdown on outside click or Escape
  useEffect(() => {
    if (!dropdownOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!dropdownRef.current?.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDropdownOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [dropdownOpen]);

  // Manage side panel Escape dismissal & focus restoration (preserving scroll position)
  useEffect(() => {
    if (!selected) return;
    requestAnimationFrame(() => closePanelBtnRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDetailPanel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selected]);

  function openDetailPanel(rec: AssessmentRecord, triggerEl: HTMLElement | null) {
    lastTriggerRef.current = triggerEl;
    setEvidenceExpanded(true);
    setSelected(rec);
  }

  function closeDetailPanel() {
    setSelected(null);
    requestAnimationFrame(() => lastTriggerRef.current?.focus());
  }

  const grouped = useMemo(() => {
    const groups: Array<{ label: string; items: AssessmentRecord[] }> = [];
    const byLabel = new Map<string, AssessmentRecord[]>();

    for (const rec of records) {
      const label = getDateGroupLabel(rec.createdAt);
      const bucket = byLabel.get(label);
      if (bucket) {
        bucket.push(rec);
      } else {
        const next = [rec];
        byLabel.set(label, next);
        groups.push({ label, items: next });
      }
    }
    return groups;
  }, [records]);

  const hasFilters = Boolean(search.trim() || verdictFilter);
  const currentFilterLabel =
    VERDICT_OPTIONS.find((o) => o.value === verdictFilter)?.label ?? 'All verdicts';

  async function handleExportCsv() {
    try {
      await api.downloadHistoryCsv({
        search: search.trim() || undefined,
        verdict: verdictFilter || undefined,
      });
      onToast('success', 'History exported to CSV.');
    } catch {
      onToast('error', "Couldn't export your history right now. Please try again.");
    }
  }

  function clearFilters() {
    setSearch('');
    setVerdictFilter('');
  }

  const selectedTokens = selected ? verdictTokens(selected.verdict) : null;

  return (
    <div className="space-y-7">
      {/* Header */}
      <header className="space-y-2">
        <h1 className="font-display text-[32px] sm:text-[40px] font-semibold leading-[1.12] tracking-[-0.025em] text-[var(--pg-text-primary)]">
          History
        </h1>
        <p className="text-[15.5px] sm:text-[16.5px] text-[var(--pg-text-secondary)]">
          Review your previous policy checks.
        </p>
      </header>

      {/* Compact Toolbar: Search + Verdict Filter + Export CSV */}
      <section className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1 min-w-0">
          <Search
            className="h-4 w-4 text-[var(--pg-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search previous checks"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search your checks…"
            className="pg-glass w-full rounded-xl pl-10 pr-4 py-2.5 min-h-[44px] text-[14.5px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] focus:outline-none focus:border-[var(--pg-primary)]/60"
          />
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {/* Custom Accessible Frosted-Glass Verdict Filter Dropdown */}
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={dropdownOpen}
              onClick={() => setDropdownOpen((open) => !open)}
              className="pg-glass pg-btn inline-flex items-center justify-between gap-2.5 rounded-xl px-4 py-2.5 min-h-[44px] min-w-[164px] text-[14px] font-medium text-[var(--pg-text-primary)] cursor-pointer whitespace-nowrap"
            >
              <span>{currentFilterLabel}</span>
              <ChevronDown
                className={`h-4 w-4 text-[var(--pg-text-muted)] transition-transform duration-190 ${
                  dropdownOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {dropdownOpen && (
              <div
                role="listbox"
                aria-label="Filter by verdict"
                className="pg-glass-modal pg-animate-dropdown absolute left-0 sm:right-0 sm:left-auto top-[calc(100%+6px)] z-30 min-w-[188px] rounded-xl p-1.5"
              >
                {VERDICT_OPTIONS.map((opt) => {
                  const active = opt.value === verdictFilter;
                  return (
                    <button
                      key={opt.value || 'all'}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        setVerdictFilter(opt.value);
                        setDropdownOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-[14px] text-left cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--pg-accent-soft)] text-[var(--pg-primary)] font-semibold'
                          : 'text-[var(--pg-text-primary)] hover:bg-[var(--pg-divider)]/60'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {active && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="pg-glass pg-btn inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 min-h-[44px] text-[14px] font-medium text-[var(--pg-text-primary)] hover:border-[var(--pg-primary)]/45 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-4 w-4 text-[var(--pg-primary)]" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        </div>
      </section>

      {error && !loading && (
        <div
          role="alert"
          style={{
            borderColor: 'var(--pg-non-compliant-border)',
            backgroundColor: 'var(--pg-non-compliant-bg)',
          }}
          className="rounded-2xl border p-4 text-[14px] text-[var(--pg-text-primary)]"
        >
          {error}
        </div>
      )}

      {/* Chronological Assessment Timeline */}
      {loading ? (
        <div className="space-y-4">
          {[0, 1, 2].map((n) => (
            <div key={n} className="pg-glass rounded-2xl h-[86px] animate-pulse" aria-hidden="true" />
          ))}
        </div>
      ) : grouped.length === 0 ? (
        <section className="pg-glass rounded-2xl px-6 py-16 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--pg-accent-soft)] text-[var(--pg-primary)]">
            <Clock className="h-6 w-6" aria-hidden="true" />
          </div>

          {hasFilters ? (
            <>
              <div className="space-y-1">
                <h2 className="font-display text-[20px] font-semibold text-[var(--pg-text-primary)]">
                  No matching checks found.
                </h2>
                <p className="text-[14.5px] text-[var(--pg-text-secondary)]">
                  Try a different search or clear your filters.
                </p>
              </div>
              <button
                type="button"
                onClick={clearFilters}
                className="pg-btn inline-flex items-center justify-center rounded-xl border border-[var(--pg-border-strong)] bg-[var(--pg-surface-elevated)] px-5 py-2.5 min-h-[44px] text-[14px] font-medium text-[var(--pg-text-primary)] cursor-pointer"
              >
                Clear filters
              </button>
            </>
          ) : (
            <>
              <div className="space-y-1">
                <h2 className="font-display text-[20px] font-semibold text-[var(--pg-text-primary)]">
                  Your previous checks will appear here.
                </h2>
                <p className="text-[14.5px] text-[var(--pg-text-secondary)]">
                  Ask about a plan to see it saved here for later.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('compliance_check')}
                className="pg-btn pg-btn-primary inline-flex items-center justify-center rounded-xl px-5 py-2.5 min-h-[44px] text-[14px] font-semibold cursor-pointer"
              >
                Check a proposal
              </button>
            </>
          )}
        </section>
      ) : (
        <div className="space-y-8">
          {grouped.map((group) => (
            <section key={group.label} className="space-y-3">
              <h2 className="font-display text-[14px] font-semibold text-[var(--pg-text-secondary)] pl-1">
                {group.label}
              </h2>

              <div className="relative pl-6 sm:pl-7">
                {/* Thin vertical timeline connector */}
                <span
                  aria-hidden="true"
                  className="absolute left-[7px] top-3 bottom-3 w-px bg-[var(--pg-divider)]"
                />

                <ul className="space-y-2.5">
                  {group.items.map((rec) => {
                    const isSelected = selected?.id === rec.id;
                    const tokens = verdictTokens(rec.verdict);
                    return (
                      <li key={rec.id} className="relative">
                        {/* Subtle timeline node */}
                        <span
                          aria-hidden="true"
                          style={{ backgroundColor: tokens.fg }}
                          className="absolute -left-[21px] sm:-left-[25px] top-6 h-2.5 w-2.5 rounded-full ring-4 ring-[var(--pg-bg)]"
                        />

                        <button
                          type="button"
                          onClick={(e) => openDetailPanel(rec, e.currentTarget)}
                          className={`pg-glass pg-card-interactive w-full rounded-2xl px-4 sm:px-5 py-4 text-left flex items-start sm:items-center justify-between gap-4 cursor-pointer ${
                            isSelected ? 'border-[var(--pg-primary)]/55 bg-[var(--pg-accent-soft)]' : ''
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <VerdictIndicator verdict={rec.verdict} size="sm" />
                              <span className="text-[12.5px] text-[var(--pg-text-muted)]">
                                {formatTime(rec.createdAt)}
                              </span>
                              {rec.outdated && (
                                <span
                                  style={{ color: 'var(--pg-approval)' }}
                                  className="inline-flex items-center gap-1 text-[12.5px] font-medium"
                                >
                                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  Policy updated since this check.
                                </span>
                              )}
                            </div>

                            <p className="text-[15px] leading-[1.5] text-[var(--pg-text-primary)] line-clamp-2">
                              {rec.proposal}
                            </p>
                          </div>

                          <ChevronRight
                            className="h-4.5 w-4.5 text-[var(--pg-text-muted)] shrink-0 mt-1 sm:mt-0 transition-transform duration-160 group-hover:translate-x-0.5"
                            aria-hidden="true"
                          />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Smooth Glass Side Panel (full-width sheet on mobile) */}
      {selected && selectedTokens && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="history-panel-title"
          className="fixed inset-0 z-[70] flex items-end md:items-stretch md:justify-end"
        >
          <div
            onClick={closeDetailPanel}
            className="fixed inset-0 bg-black/45 backdrop-blur-xs"
            aria-hidden="true"
          />

          <aside className="pg-glass-modal pg-animate-sheet md:pg-animate-drawer relative z-10 w-full md:max-w-[520px] max-h-[90dvh] md:max-h-none md:h-full rounded-t-[24px] md:rounded-t-none md:rounded-l-[24px] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between gap-3 px-6 py-5 border-b border-[var(--pg-divider)] shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <VerdictSeal verdict={selected.verdict} size={46} />
                <div className="min-w-0">
                  <h2
                    id="history-panel-title"
                    style={{ color: selectedTokens.fg }}
                    className="font-display text-[20px] sm:text-[22px] font-semibold leading-tight truncate"
                  >
                    {selected.verdict}
                  </h2>
                  <p className="text-[12.5px] text-[var(--pg-text-muted)]">
                    {getDateGroupLabel(selected.createdAt)} · {formatTime(selected.createdAt)}
                  </p>
                </div>
              </div>

              <button
                ref={closePanelBtnRef}
                type="button"
                aria-label="Close check details"
                onClick={closeDetailPanel}
                className="pg-btn inline-flex h-10 w-10 items-center justify-center rounded-xl text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)] hover:bg-[var(--pg-divider)] cursor-pointer shrink-0"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
              {selected.outdated && (
                <div
                  style={{
                    borderColor: 'var(--pg-approval-border)',
                    backgroundColor: 'var(--pg-approval-bg)',
                  }}
                  className="rounded-xl border px-4 py-3 flex items-start gap-2.5 text-[13.5px] text-[var(--pg-text-primary)]"
                >
                  <AlertTriangle
                    className="h-4.5 w-4.5 shrink-0 mt-0.5"
                    style={{ color: 'var(--pg-approval)' }}
                    aria-hidden="true"
                  />
                  <span>Policy updated since this check.</span>
                </div>
              )}

              <div className="space-y-1.5">
                <h3 className="font-display text-[13.5px] font-semibold text-[var(--pg-text-secondary)]">
                  What you asked
                </h3>
                <p className="rounded-xl bg-[var(--pg-surface-elevated)]/70 border border-[var(--pg-border-subtle)] p-4 text-[14.5px] leading-[1.6] text-[var(--pg-text-primary)]">
                  {selected.proposal}
                </p>
              </div>

              <div className="space-y-1.5">
                <h3 className="font-display text-[13.5px] font-semibold text-[var(--pg-text-secondary)]">
                  Why?
                </h3>
                <p className="text-[15px] leading-[1.65] text-[var(--pg-text-primary)]">
                  {selected.reasoning}
                </p>
              </div>

              <div className="space-y-1.5">
                <h3 className="font-display text-[13.5px] font-semibold text-[var(--pg-text-secondary)]">
                  What should I do next?
                </h3>
                <p className="text-[15px] leading-[1.65] font-medium text-[var(--pg-text-primary)]">
                  {selected.recommendedNextStep}
                </p>
              </div>

              {selected.requiredApprover && (
                <div className="flex items-start gap-2.5 rounded-xl bg-[var(--pg-surface-elevated)]/70 border border-[var(--pg-border-subtle)] px-4 py-3 text-[14px] text-[var(--pg-text-primary)]">
                  <UserCheck
                    className="h-4 w-4 shrink-0 mt-0.5 text-[var(--pg-primary)]"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="font-semibold">Approval needed from: </strong>
                    {selected.requiredApprover}
                  </span>
                </div>
              )}

              {selected.missingInformation.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="font-display text-[13.5px] font-semibold text-[var(--pg-text-secondary)]">
                    Details to include
                  </h3>
                  <ul className="space-y-1 pl-5 list-disc text-[14px] text-[var(--pg-text-secondary)] leading-relaxed">
                    {selected.missingInformation.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Supporting Policy Evidence */}
              <div className="border-t border-[var(--pg-divider)] pt-4 space-y-2.5">
                <button
                  type="button"
                  aria-expanded={evidenceExpanded}
                  onClick={() => setEvidenceExpanded((v) => !v)}
                  className="inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--pg-text-primary)] cursor-pointer"
                >
                  <Bookmark className="h-4 w-4 text-[var(--pg-primary)]" aria-hidden="true" />
                  <span>Policy evidence</span>
                  <ChevronDown
                    className={`h-4 w-4 text-[var(--pg-text-muted)] transition-transform duration-200 ${
                      evidenceExpanded ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                <div className="pg-accordion" data-open={evidenceExpanded ? 'true' : 'false'}>
                  <div className="pg-accordion-inner space-y-3 pt-1">
                    {selected.citations.length === 0 ? (
                      <p className="text-[13.5px] text-[var(--pg-text-muted)]">
                        No matching policy passage was recorded for this check.
                      </p>
                    ) : (
                      selected.citations.map((cit, i) => {
                        const snap = selected.evidenceSnapshot.find(
                          (e) => e.chunk_id === cit.chunk_id
                        );
                        return (
                          <figure
                            key={`${cit.chunk_id}-${i}`}
                            className="rounded-xl bg-[var(--pg-surface-elevated)]/85 border border-[var(--pg-border-subtle)] p-4 space-y-2"
                          >
                            <figcaption className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="font-semibold text-[var(--pg-text-primary)]">
                                  {cit.document}
                                </span>
                                <span aria-hidden="true" className="text-[var(--pg-text-muted)]">
                                  ·
                                </span>
                                <span className="text-[var(--pg-text-secondary)]">
                                  Page {cit.page}
                                </span>
                                {cit.clause && (
                                  <>
                                    <span aria-hidden="true" className="text-[var(--pg-text-muted)]">
                                      ·
                                    </span>
                                    <span className="text-[var(--pg-text-secondary)]">
                                      {cit.clause}
                                    </span>
                                  </>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => onOpenPolicyByName(cit.document, cit.page)}
                                className="pg-chip inline-flex items-center gap-1 rounded-lg bg-[var(--pg-accent-soft)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--pg-accent-dark)] hover:bg-[var(--pg-accent)] hover:text-[var(--pg-accent-fg)] cursor-pointer shrink-0"
                              >
                                <Eye className="h-3 w-3" aria-hidden="true" />
                                <span>Open PDF</span>
                              </button>
                            </figcaption>
                            <blockquote
                              style={{ borderColor: 'var(--pg-accent)' }}
                              className="border-l-2 pl-3.5 text-[13.5px] leading-[1.6]"
                            >
                              {snap ? (
                                <HighlightedQuoteText text={snap.text} quote={cit.exact_quote} />
                              ) : (
                                <span className="text-[var(--pg-text-primary)]">
                                  &ldquo;{cit.exact_quote}&rdquo;
                                </span>
                              )}
                            </blockquote>
                          </figure>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
