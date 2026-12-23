import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  Eye,
  FileText,
  FileUp,
  GraduationCap,
  HeartHandshake,
  Home,
  Laptop,
  Loader2,
  MessageSquarePlus,
  MoreHorizontal,
  Plane,
  Receipt,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../api/client';
import { friendlyUploadError } from '../lib/friendlyError';
import { classifyPolicyDomain, DOMAIN_META, DOMAIN_TABS, type PolicyDomain } from '../lib/policyDomains';
import type { PolicyDocument } from '../types';

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

function categoryIcon(category: string) {
  const c = category.toLowerCase();
  if (c.includes('travel')) return Plane;
  if (c.includes('expense') || c.includes('meal')) return Receipt;
  if (c.includes('procure') || c.includes('vendor')) return ShoppingBag;
  if (c.includes('security') || c.includes('data') || c.includes('privacy')) return ShieldCheck;
  if (c.includes('remote') || c.includes('hybrid')) return Laptop;
  if (c.includes('leave') || c.includes('pto')) return CalendarDays;
  if (c.includes('hiring') || c.includes('job') || c.includes('recruit')) return Users;
  if (c.includes('intern')) return Briefcase;
  if (c.includes('outside') || c.includes('moonlight') || c.includes('freelanc')) return Sparkles;
  if (c.includes('conduct') || c.includes('harass')) return HeartHandshake;
  if (c.includes('career') || c.includes('learning')) return BookOpenCheck;
  if (c.includes('attendance') || c.includes('exam') || c.includes('scholarship')) return GraduationCap;
  if (c.includes('hostel')) return Home;
  if (c.includes('event') || c.includes('club')) return Building2;
  return FileText;
}

type UploadFeedback =
  | { phase: 'idle' }
  | { phase: 'uploading' }
  | { phase: 'reading' }
  | { phase: 'added'; message: string }
  | { phase: 'error'; message: string };

export function PolicyLibraryPage({
  isSeeding = false,
  onChanged,
  onViewPdf,
  onAskAbout,
  onToast,
}: {
  isSeeding?: boolean;
  onChanged: () => void;
  onViewPdf: (doc: PolicyDocument) => void;
  onAskAbout: (doc: PolicyDocument) => void;
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [documents, setDocuments] = useState<PolicyDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploadState, setUploadState] = useState<UploadFeedback>({ phase: 'idle' });
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState<PolicyDocument | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [activeDomain, setActiveDomain] = useState<PolicyDomain>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);

  const isUploading = uploadState.phase === 'uploading' || uploadState.phase === 'reading';

  async function refresh() {
    setLoadError(null);
    try {
      const data = await api.listPolicies();
      setDocuments(data.documents);
    } catch {
      setLoadError("We couldn't load your policies right now. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  // Poll gently while startup sample indexing runs so new policies pop in live
  useEffect(() => {
    if (!isSeeding) return;
    const t = window.setInterval(() => void refresh(), 2200);
    return () => window.clearInterval(t);
  }, [isSeeding]);

  useEffect(() => {
    if (!openMenuId) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-policy-menu]')) {
        setOpenMenuId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [openMenuId]);

  useEffect(() => {
    if (!confirmDeleteDoc) return;
    requestAnimationFrame(() => cancelBtnRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDeleteDialog();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [confirmDeleteDoc]);

  const domainCounts = useMemo(() => {
    const counts: Record<PolicyDomain, number> = {
      all: documents.length,
      corporate: 0,
      jobs: 0,
      colleges: 0,
    };
    for (const d of documents) {
      counts[classifyPolicyDomain(d)]++;
    }
    return counts;
  }, [documents]);

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      if (activeDomain !== 'all' && classifyPolicyDomain(doc) !== activeDomain) return false;
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.category.toLowerCase().includes(q) ||
        doc.filename.toLowerCase().includes(q)
      );
    });
  }, [documents, activeDomain, searchQuery]);

  function openDeleteDialog(doc: PolicyDocument, triggerEl?: HTMLElement | null) {
    lastTriggerRef.current = triggerEl ?? null;
    setOpenMenuId(null);
    setConfirmDeleteDoc(doc);
  }

  function closeDeleteDialog() {
    setConfirmDeleteDoc(null);
    requestAnimationFrame(() => lastTriggerRef.current?.focus());
  }

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0 || isUploading) return;
    const files = Array.from(fileList);

    const nonPdf = files.some(
      (f) => !f.name.toLowerCase().endsWith('.pdf') && f.type !== 'application/pdf'
    );
    if (nonPdf) {
      const msg = 'Please select a PDF file ending in .pdf.';
      setUploadState({
        phase: 'error',
        message: msg,
      });
      onToast('error', msg);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploadState({ phase: 'uploading' });
    const readingTimer = window.setTimeout(() => {
      setUploadState((curr) => (curr.phase === 'uploading' ? { phase: 'reading' } : curr));
    }, 350);

    try {
      const res = await api.uploadPolicies(files);
      window.clearTimeout(readingTimer);
      setDocuments(res.documents);
      onChanged();

      const added = res.outcomes.filter((o) => o.status === 'indexed' || o.status === 'partial');
      const duplicate = res.outcomes.some((o) => o.status === 'skipped_duplicate');
      const failed = res.outcomes.find((o) => o.status === 'failed');

      if (added.length > 0) {
        const msg = added.length === 1 ? 'Policy added' : `${added.length} policies added`;
        setUploadState({ phase: 'added', message: msg });
        onToast('success', msg);
      } else if (duplicate) {
        const msg = 'This policy is already in your library.';
        setUploadState({ phase: 'error', message: msg });
        onToast('info', msg);
      } else {
        const rawErr = failed ? (failed.error || failed.message) : 'Unable to add policy';
        console.warn('[PolicyGuard] Upload rejected:', rawErr);
        const msg = failed ? friendlyUploadError(rawErr) : 'Unable to add policy';
        setUploadState({ phase: 'error', message: msg });
        onToast('error', msg);
      }
    } catch (err) {
      window.clearTimeout(readingTimer);
      console.warn('[PolicyGuard] Upload request error:', err instanceof Error ? err.message : String(err));
      const msg = friendlyUploadError(err);
      setUploadState({ phase: 'error', message: msg });
      onToast('error', msg);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDeleteDoc) return;
    const target = confirmDeleteDoc;
    setConfirmDeleteDoc(null);
    setDeletingId(target.id);

    try {
      const res = await api.deletePolicy(target.id);
      setDocuments(res.documents);
      onChanged();
      onToast('success', 'Policy deleted.');
    } catch {
      onToast('error', "We couldn't delete this policy right now. Please try again.");
    } finally {
      setDeletingId(null);
      requestAnimationFrame(() => lastTriggerRef.current?.focus());
    }
  }

  return (
    <div className="space-y-7">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-2">
          <h1 className="font-display text-[34px] sm:text-[42px] font-semibold leading-[1.08] tracking-[-0.025em] text-[var(--pg-text-primary)]">
            Policies
          </h1>
          <p className="text-[15.5px] sm:text-[16.5px] text-[var(--pg-text-secondary)] max-w-xl">
            Click any policy card to read the full PDF or Reader View. Filter across corporate, jobs, and college handbooks.
          </p>
        </div>

        {isSeeding && (
          <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--pg-accent)]/35 bg-[var(--pg-accent-soft)] px-3.5 py-2 text-[13px] font-medium text-[var(--pg-text-primary)] self-start sm:self-auto">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--pg-accent)]" aria-hidden="true" />
            <span>Adding sample policies…</span>
          </div>
        )}
      </header>

      {/* Drag & Drop Upload Shelf */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          if (!dragActive) setDragActive(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setDragActive(false);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          void handleFiles(e.dataTransfer.files);
        }}
        className={`pg-glass rounded-2xl p-5 sm:p-6 border border-dashed transition-all duration-200 ${
          dragActive
            ? 'border-[var(--pg-accent)] bg-[var(--pg-accent-soft)] scale-[1.01]'
            : 'border-[var(--pg-border-strong)]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          multiple
          className="sr-only"
          id="policy-file-input"
          onChange={(e) => void handleFiles(e.target.files)}
        />

        <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-5 text-center sm:text-left">
          <div
            className={`flex h-12 w-12 items-center justify-center rounded-xl border transition-transform duration-200 shrink-0 ${
              dragActive
                ? 'border-[var(--pg-accent)] bg-[var(--pg-accent)] text-[var(--pg-accent-fg)] -translate-y-1 scale-105'
                : 'border-[var(--pg-border-subtle)] bg-[var(--pg-accent-soft)] text-[var(--pg-accent)]'
            }`}
          >
            {isUploading ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : uploadState.phase === 'added' ? (
              <CheckCircle2 className="h-5 w-5" style={{ color: 'var(--pg-compliant)' }} aria-hidden="true" />
            ) : uploadState.phase === 'error' ? (
              <AlertCircle className="h-5 w-5" style={{ color: 'var(--pg-non-compliant)' }} aria-hidden="true" />
            ) : (
              <FileUp className="h-5 w-5" aria-hidden="true" />
            )}
          </div>

          <div className="flex-1 min-w-0 space-y-0.5">
            <h2 className="font-display text-[18px] font-semibold text-[var(--pg-text-primary)]">
              {uploadState.phase === 'uploading'
                ? 'Uploading…'
                : uploadState.phase === 'reading'
                  ? 'Reading document…'
                  : uploadState.phase === 'added'
                    ? uploadState.message
                    : uploadState.phase === 'error'
                      ? 'Unable to add policy'
                      : 'Drop your own policy PDFs here'}
            </h2>
            <p className="text-[13.5px] text-[var(--pg-text-secondary)]">
              {uploadState.phase === 'error'
                ? uploadState.message
                : uploadState.phase === 'added'
                  ? 'Your policy is ready to read and check.'
                  : 'PDF files only — uploaded files appear right below.'}
            </p>
          </div>

          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="pg-btn pg-btn-primary pg-tap-ring inline-flex items-center justify-center rounded-xl px-5 py-2.5 min-h-[44px] text-[14px] font-semibold disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Choose PDF files
          </button>
        </div>
      </section>

      {/* Domain Filter Tabs & Quick Search */}
      {documents.length > 0 && (
        <section className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Filter policies by category group"
            className="flex flex-wrap items-center gap-1.5"
          >
            {DOMAIN_TABS.map((tab) => {
              const active = activeDomain === tab.id;
              const count = domainCounts[tab.id];
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveDomain(tab.id)}
                  className={`pg-chip pg-tap-ring inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[13.5px] font-semibold cursor-pointer whitespace-nowrap ${
                    active
                      ? 'pg-btn-primary'
                      : 'pg-glass text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)] hover:border-[var(--pg-accent)]/45'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className="rounded-md px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums"
                    style={{
                      backgroundColor: active
                        ? 'rgba(255, 255, 255, 0.22)'
                        : 'color-mix(in srgb, var(--pg-text-primary) 8%, transparent)',
                      color: active ? '#FFF9F4' : 'var(--pg-text-muted)',
                    }}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-[260px] shrink-0">
            <Search
              className="h-4 w-4 text-[var(--pg-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search policies"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find a policy…"
              className="pg-glass w-full rounded-xl pl-10 pr-4 py-2 min-h-[42px] text-[14px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] focus:outline-none focus:border-[var(--pg-accent)]/60"
            />
          </div>
        </section>
      )}

      {/* Load error */}
      {loadError && !loading && (
        <div
          role="alert"
          style={{
            borderColor: 'var(--pg-non-compliant-border)',
            backgroundColor: 'var(--pg-non-compliant-bg)',
          }}
          className="rounded-2xl border p-4 flex items-center justify-between gap-4 text-[14px] text-[var(--pg-text-primary)]"
        >
          <span className="flex items-center gap-2.5">
            <AlertCircle
              className="h-4.5 w-4.5 shrink-0"
              style={{ color: 'var(--pg-non-compliant)' }}
              aria-hidden="true"
            />
            {loadError}
          </span>
          <button
            type="button"
            onClick={() => void refresh()}
            className="pg-btn rounded-lg border border-[var(--pg-border-strong)] bg-[var(--pg-surface-elevated)] px-3.5 py-1.5 text-[13px] font-medium cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Document Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <div
              key={n}
              className="pg-glass rounded-2xl p-5 h-[196px] animate-pulse"
              aria-hidden="true"
            />
          ))}
        </div>
      ) : filteredDocuments.length === 0 ? (
        <section className="pg-glass rounded-2xl px-6 py-16 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--pg-accent-soft)] text-[var(--pg-accent)]">
            <FileText className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-[21px] font-semibold text-[var(--pg-text-primary)]">
              {documents.length === 0 ? 'No policies added yet.' : 'No policies match that filter.'}
            </h2>
            <p className="text-[14.5px] text-[var(--pg-text-secondary)]">
              {documents.length === 0
                ? 'Upload a policy PDF to get started.'
                : 'Try another keyword or show all policies.'}
            </p>
          </div>
          {documents.length === 0 ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="pg-btn pg-btn-primary inline-flex items-center justify-center rounded-xl px-5 py-2.5 min-h-[44px] text-[14px] font-semibold cursor-pointer"
            >
              Add Policy
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setActiveDomain('all');
                setSearchQuery('');
              }}
              className="pg-btn rounded-xl border border-[var(--pg-border-strong)] bg-[var(--pg-surface-elevated)] px-5 py-2.5 min-h-[44px] text-[14px] font-semibold text-[var(--pg-text-primary)] cursor-pointer"
            >
              Show all policies
            </button>
          )}
        </section>
      ) : (
        <section
          aria-label="Policy documents"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {filteredDocuments.map((doc) => {
            const Icon = categoryIcon(doc.category);
            const domain = classifyPolicyDomain(doc);
            const domainMeta = DOMAIN_META[domain];
            const menuOpen = openMenuId === doc.id;
            const isDeleting = deletingId === doc.id;
            const cleanTitle = doc.title.replace(/^SAMPLE\s+/i, '');

            return (
              <article
                key={doc.id}
                onClick={() => onViewPdf(doc)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onViewPdf(doc);
                  }
                }}
                aria-label={`Read ${cleanTitle}`}
                className={`pg-glass pg-card-interactive pg-tap-ring group rounded-2xl p-5 flex flex-col justify-between gap-4 cursor-pointer text-left ${
                  isDeleting ? 'opacity-50 pointer-events-none' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="flex h-11 w-11 items-center justify-center rounded-xl shrink-0 transition-transform duration-240 group-hover:scale-105 group-hover:-rotate-3"
                      style={{ backgroundColor: domainMeta.bg, color: domainMeta.fg }}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <span
                      className="rounded-md px-2 py-0.5 text-[11.5px] font-semibold"
                      style={{ backgroundColor: domainMeta.bg, color: domainMeta.fg }}
                    >
                      {domainMeta.shortLabel}
                    </span>
                  </div>

                  {/* Card action menu */}
                  <div
                    className="relative"
                    data-policy-menu
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      aria-label={`Actions for ${cleanTitle}`}
                      aria-haspopup="menu"
                      aria-expanded={menuOpen}
                      onClick={() => setOpenMenuId((curr) => (curr === doc.id ? null : doc.id))}
                      className="pg-btn inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)] hover:bg-[var(--pg-bg-secondary)] cursor-pointer"
                    >
                      <MoreHorizontal className="h-4.5 w-4.5" aria-hidden="true" />
                    </button>

                    {menuOpen && (
                      <div
                        role="menu"
                        className="pg-glass-modal pg-animate-dropdown absolute right-0 top-10 z-20 min-w-[168px] rounded-xl p-1.5 space-y-0.5"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            onViewPdf(doc);
                          }}
                          className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] font-medium text-[var(--pg-text-primary)] hover:bg-[var(--pg-bg-secondary)] transition-colors cursor-pointer text-left"
                        >
                          <Eye className="h-4 w-4 shrink-0 text-[var(--pg-primary)]" aria-hidden="true" />
                          <span>View PDF</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            onAskAbout(doc);
                          }}
                          className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] font-medium text-[var(--pg-text-primary)] hover:bg-[var(--pg-bg-secondary)] transition-colors cursor-pointer text-left"
                        >
                          <MessageSquarePlus className="h-4 w-4 shrink-0 text-[var(--pg-accent)]" aria-hidden="true" />
                          <span>Ask about policy</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={(e) => openDeleteDialog(doc, e.currentTarget)}
                          style={{ color: 'var(--pg-non-compliant)' }}
                          className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] font-medium hover:bg-[var(--pg-non-compliant-bg)] transition-colors cursor-pointer text-left"
                        >
                          <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5 min-w-0">
                  <p className="text-[12.5px] font-semibold text-[var(--pg-text-secondary)]">
                    {doc.category}
                  </p>
                  <h2 className="font-display text-[17.5px] font-semibold leading-[1.28] text-[var(--pg-text-primary)] line-clamp-2 group-hover:text-[var(--pg-primary)] transition-colors">
                    {cleanTitle}
                  </h2>
                </div>

                <div className="pt-3 border-t border-[var(--pg-divider)] flex items-center justify-between gap-2 text-[12.5px]">
                  <span className="text-[var(--pg-text-muted)] truncate">
                    {doc.pageCount} {doc.pageCount === 1 ? 'page' : 'pages'} · {formatDate(doc.updatedAt)}
                  </span>
                  <span
                    className="inline-flex items-center gap-1 font-semibold text-[var(--pg-accent-dark)] group-hover:translate-x-0.5 transition-transform shrink-0"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>View PDF</span>
                  </span>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Delete Confirmation Dialog */}
      {confirmDeleteDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-policy-title"
          onClick={closeDeleteDialog}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#18120E]/55 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="pg-glass-modal pg-animate-modal w-full max-w-md rounded-2xl p-6 space-y-5"
          >
            <div className="space-y-2">
              <h2
                id="delete-policy-title"
                className="font-display text-[22px] font-semibold text-[var(--pg-text-primary)]"
              >
                Delete this policy?
              </h2>
              <p className="text-[14.5px] leading-[1.55] text-[var(--pg-text-secondary)]">
                <span className="font-semibold text-[var(--pg-text-primary)]">
                  {confirmDeleteDoc.title}
                </span>{' '}
                will be removed from your library. Past checks that used it will stay in your history.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                ref={cancelBtnRef}
                type="button"
                onClick={closeDeleteDialog}
                className="pg-btn rounded-xl border border-[var(--pg-border-strong)] bg-[var(--pg-surface-elevated)] px-4 py-2.5 min-h-[42px] text-[14px] font-semibold text-[var(--pg-text-primary)] hover:bg-[var(--pg-bg-secondary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="pg-btn rounded-xl bg-[#B03535] hover:bg-[#942B2B] px-4 py-2.5 min-h-[42px] text-[14px] font-semibold text-white cursor-pointer"
              >
                Delete policy
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
