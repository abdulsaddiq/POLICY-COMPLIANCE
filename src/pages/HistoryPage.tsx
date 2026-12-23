import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Loader2,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { HighlightedQuoteText, VerdictIndicator } from '../components/VerdictBadge';
import type { AssessmentRecord } from '../types';

const PAGE_SIZE = 10;

function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function HistoryPage({
  onToast,
}: {
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [records, setRecords] = useState<AssessmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [verdictFilter, setVerdictFilter] = useState('');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | '7d' | '30d'>('all');
  const [outdatedOnly, setOutdatedOnly] = useState(false);
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AssessmentRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await api.listHistory({
          search: search.trim() || undefined,
          verdict: verdictFilter || undefined,
          outdated: outdatedOnly ? 'true' : undefined,
        });
        setRecords(data.assessments);
        setPage(1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load assessment history.';
        setError(msg);
        onToast('error', msg);
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => window.clearTimeout(t);
  }, [search, verdictFilter, outdatedOnly, onToast]);

  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);

  const filtered = useMemo(() => {
    const now = Date.now();
    const list = records.filter((rec) => {
      if (dateFilter === 'all') return true;
      const ageMs = now - new Date(rec.createdAt).getTime();
      if (dateFilter === 'today') {
        return new Date(rec.createdAt).toDateString() === new Date().toDateString();
      }
      if (dateFilter === '7d') return ageMs <= 7 * 24 * 60 * 60 * 1000;
      if (dateFilter === '30d') return ageMs <= 30 * 24 * 60 * 60 * 1000;
      return true;
    });
    return [...list].sort((a, b) =>
      sortOrder === 'newest'
        ? b.createdAt.localeCompare(a.createdAt)
        : a.createdAt.localeCompare(b.createdAt)
    );
  }, [records, dateFilter, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const hasFilters = Boolean(search || verdictFilter || dateFilter !== 'all' || outdatedOnly);

  const csvUrl = api.exportHistoryCsvUrl({
    search: search.trim() || undefined,
    verdict: verdictFilter || undefined,
    outdated: outdatedOnly ? 'true' : undefined,
  });

  function clearFilters() {
    setSearch('');
    setVerdictFilter('');
    setDateFilter('all');
    setOutdatedOnly(false);
    setPage(1);
  }

  return (
    <div className="space-y-7">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[var(--pg-divider)] pb-6">
        <div className="space-y-2">
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)]">
            Audit Archive
          </div>
          <h1 className="font-serif text-[32px] sm:text-[38px] font-medium leading-[1.12] text-[var(--pg-text-primary)]">
            Assessment History
          </h1>
          <p className="text-[15px] text-[var(--pg-text-secondary)] max-w-2xl leading-relaxed">
            Search, filter, and inspect saved compliance decisions with their original evidence
            snapshots. Opening a record never reruns Gemini.
          </p>
        </div>

        <a
          href={csvUrl}
          download="policyguard_history.csv"
          className="pg-btn inline-flex items-center gap-2 rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] px-4 py-2 text-xs font-semibold text-[var(--pg-text-primary)] hover:border-[var(--pg-accent)] whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Export CSV
        </a>
      </header>

      {/* Filter Toolbar */}
      <section className="pg-surface-elevated rounded-lg p-3.5 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1 min-w-0">
          <Search
            className="h-4 w-4 text-[var(--pg-text-muted)] absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search assessment history"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search proposals, reasoning, or policy names…"
            className="w-full rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface)] pl-9 pr-3 py-2 text-[13px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] focus:border-[var(--pg-focus)] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by verdict"
            value={verdictFilter}
            onChange={(e) => setVerdictFilter(e.target.value)}
            className="rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface)] px-2.5 py-2 text-xs font-medium text-[var(--pg-text-primary)] focus:border-[var(--pg-focus)] focus:outline-none"
          >
            <option value="">All verdicts</option>
            <option value="Compliant">Compliant</option>
            <option value="Non-Compliant">Non-Compliant</option>
            <option value="Requires Approval">Requires Approval</option>
          </select>

          <select
            aria-label="Filter by date range"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as 'all' | 'today' | '7d' | '30d')}
            className="rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface)] px-2.5 py-2 text-xs font-medium text-[var(--pg-text-primary)] focus:border-[var(--pg-focus)] focus:outline-none"
          >
            <option value="all">All dates</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
          </select>

          <select
            aria-label="Sort assessments"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
            className="rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface)] px-2.5 py-2 text-xs font-medium text-[var(--pg-text-primary)] focus:border-[var(--pg-focus)] focus:outline-none"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface)] text-xs font-medium text-[var(--pg-text-primary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={outdatedOnly}
              onChange={(e) => setOutdatedOnly(e.target.checked)}
              className="accent-[var(--pg-primary)]"
            />
            Outdated only
          </label>

          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-semibold text-[var(--pg-primary)] hover:underline px-1.5 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </section>

      {error && (
        <div
          role="alert"
          style={{
            borderColor: 'var(--pg-non-compliant-border)',
            backgroundColor: 'var(--pg-non-compliant-bg)',
          }}
          className="rounded-lg border p-4 text-[13px] text-[var(--pg-text-primary)]"
        >
          {error}
        </div>
      )}

      {/* Archive List */}
      <section className="pg-paper rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-sm text-[var(--pg-text-secondary)] flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading archive…
          </div>
        ) : paginated.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Clock className="h-8 w-8 text-[var(--pg-text-muted)] mx-auto" aria-hidden="true" />
            <h2 className="font-serif text-xl font-medium text-[var(--pg-text-primary)]">
              No archived assessments found
            </h2>
            <p className="text-sm text-[var(--pg-text-secondary)] max-w-md mx-auto">
              {hasFilters
                ? 'Adjust or clear your active filters to view saved records.'
                : 'Completed checks from Compliance Check will be stored here permanently.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--pg-divider)]">
            {paginated.map((rec) => {
              const docNames = Array.from(new Set(rec.citations.map((c) => c.document)));
              return (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => setSelected(rec)}
                  className="w-full px-5 py-4 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--pg-surface-elevated)] transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <VerdictIndicator verdict={rec.verdict} size="sm" />
                      {rec.outdated && (
                        <span
                          style={{
                            color: 'var(--pg-approval)',
                            backgroundColor: 'var(--pg-approval-bg)',
                            borderColor: 'var(--pg-approval-border)',
                          }}
                          className="inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold"
                        >
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          Outdated policy
                        </span>
                      )}
                      <span className="font-mono text-[11px] text-[var(--pg-text-muted)]">
                        {formatTimestamp(rec.createdAt)}
                      </span>
                    </div>
                    <p className="text-[14px] font-medium text-[var(--pg-text-primary)] line-clamp-2 leading-snug">
                      {rec.proposal}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-[var(--pg-text-muted)]">
                      <span>{rec.id}</span>
                      <span>{rec.citations.length} citations</span>
                      {docNames.length > 0 && (
                        <span className="truncate max-w-md">{docNames.join(', ')}</span>
                      )}
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--pg-primary)] shrink-0 self-end sm:self-center">
                    <span>View details</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {filtered.length > PAGE_SIZE && (
          <div className="px-5 py-3 border-t border-[var(--pg-divider)] bg-[var(--pg-surface-elevated)] flex items-center justify-between text-xs text-[var(--pg-text-secondary)]">
            <span className="font-mono tabular-nums">
              Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of{' '}
              {filtered.length}
            </span>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={page === 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
                className="inline-flex h-8 w-8 items-center justify-center rounded border border-[var(--pg-border)] bg-[var(--pg-surface)] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="px-2 font-mono tabular-nums">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page === totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next page"
                className="inline-flex h-8 w-8 items-center justify-center rounded border border-[var(--pg-border)] bg-[var(--pg-surface)] disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Frosted Slide-over Detail Drawer */}
      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="history-detail-title"
          className="fixed inset-0 z-[70] flex justify-end"
        >
          <div
            onClick={() => setSelected(null)}
            className="fixed inset-0 bg-black/45 backdrop-blur-xs"
            aria-hidden="true"
          />
          <aside className="pg-glass-modal pg-animate-drawer relative z-10 h-full w-full max-w-xl flex flex-col border-l border-[var(--pg-border)]">
            <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-[var(--pg-divider)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <h2
                  id="history-detail-title"
                  className="font-serif text-xl font-medium text-[var(--pg-text-primary)] truncate"
                >
                  Saved Assessment
                </h2>
                <VerdictIndicator verdict={selected.verdict} size="sm" />
              </div>
              <button
                type="button"
                aria-label="Close detail panel"
                onClick={() => setSelected(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--pg-text-secondary)] hover:bg-[var(--pg-bg-secondary)] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-[13.5px]">
              {selected.outdated && (
                <div
                  style={{
                    borderColor: 'var(--pg-approval-border)',
                    backgroundColor: 'var(--pg-approval-bg)',
                  }}
                  className="rounded-md border p-3.5 flex items-start gap-2.5 text-xs text-[var(--pg-text-primary)]"
                >
                  <AlertTriangle
                    className="h-4 w-4 shrink-0 mt-0.5"
                    style={{ color: 'var(--pg-approval)' }}
                    aria-hidden="true"
                  />
                  <div>
                    <strong>Outdated policy reference.</strong>{' '}
                    {selected.outdatedReason ||
                      'A policy cited in this assessment was modified or deleted.'}
                  </div>
                </div>
              )}

              <div className="font-mono text-[11px] text-[var(--pg-text-muted)] flex flex-wrap gap-x-3 gap-y-1">
                <span>{selected.id}</span>
                <span>{formatTimestamp(selected.createdAt)}</span>
                <span>{selected.model}</span>
                <span>{selected.promptVersion}</span>
                <span>{selected.latencyMs} ms</span>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--pg-text-muted)]">
                  Proposal
                </h3>
                <p className="rounded-md border border-[var(--pg-divider)] bg-[var(--pg-surface)] p-3.5 text-[var(--pg-text-primary)] leading-relaxed">
                  {selected.proposal}
                </p>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--pg-text-muted)]">
                  Reasoning
                </h3>
                <p className="text-[var(--pg-text-primary)] leading-relaxed">{selected.reasoning}</p>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--pg-text-muted)]">
                  Recommended Next Step
                </h3>
                <p className="font-medium text-[var(--pg-text-primary)] leading-relaxed">
                  {selected.recommendedNextStep}
                </p>
              </div>

              {selected.requiredApprover && (
                <div className="space-y-1">
                  <h3 className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--pg-text-muted)]">
                    <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Required Approver
                  </h3>
                  <p className="font-semibold text-[var(--pg-text-primary)]">
                    {selected.requiredApprover}
                  </p>
                </div>
              )}

              {selected.missingInformation.length > 0 && (
                <div className="space-y-1">
                  <h3 className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--pg-text-muted)]">
                    Missing Information
                  </h3>
                  <ul className="list-disc pl-5 space-y-0.5 text-[var(--pg-text-secondary)]">
                    {selected.missingInformation.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-2.5 pt-4 border-t border-[var(--pg-divider)]">
                <h3 className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--pg-text-muted)]">
                  <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                  Evidence Snapshot ({selected.citations.length})
                </h3>
                {selected.citations.length === 0 ? (
                  <p className="text-xs text-[var(--pg-text-muted)]">
                    No matching policy quote was recorded for this check.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {selected.citations.map((cit, i) => {
                      const snap = selected.evidenceSnapshot.find(
                        (e) => e.chunk_id === cit.chunk_id
                      );
                      return (
                        <article
                          key={`${cit.chunk_id}-${i}`}
                          className="rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface)] p-3.5 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-[var(--pg-text-primary)]">
                              {cit.document}
                            </span>
                            <span className="font-mono text-[11px] text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)]">
                              p.{cit.page} · {cit.clause}
                            </span>
                          </div>
                          <blockquote className="border-l-2 border-[var(--pg-accent)] pl-3 text-[12.5px]">
                            {snap ? (
                              <HighlightedQuoteText text={snap.text} quote={cit.exact_quote} />
                            ) : (
                              <p className="text-[var(--pg-text-primary)] leading-relaxed">
                                “{cit.exact_quote}”
                              </p>
                            )}
                          </blockquote>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
