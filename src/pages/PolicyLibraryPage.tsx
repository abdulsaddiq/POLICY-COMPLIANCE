import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  FileUp,
  Laptop,
  Loader2,
  MoreHorizontal,
  Plane,
  Receipt,
  ShieldCheck,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import { friendlyUploadError } from '../lib/friendlyError';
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
  if (c.includes('remote') || c.includes('hybrid') || c.includes('work')) return Laptop;
  return FileText;
}

type UploadFeedback =
  | { phase: 'idle' }
  | { phase: 'uploading' }
  | { phase: 'reading' }
  | { phase: 'added'; message: string }
  | { phase: 'error'; message: string };

export function PolicyLibraryPage({
  onChanged,
  onToast,
}: {
  onChanged: () => void;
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

  // Close open 3-dot menu on outside click or Escape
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

  // Manage confirmation dialog focus & Escape dismissal
  useEffect(() => {
    if (!confirmDeleteDoc) return;
    requestAnimationFrame(() => cancelBtnRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDeleteDialog();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [confirmDeleteDoc]);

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

    const nonPdf = files.some((f) => !f.name.toLowerCase().endsWith('.pdf') && f.type !== 'application/pdf');
    if (nonPdf) {
      setUploadState({
        phase: 'error',
        message: "We couldn't read this PDF. Please choose another file.",
      });
      onToast('error', "We couldn't read this PDF. Please choose another file.");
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
        const msg = failed ? friendlyUploadError(failed.error || failed.message) : 'Unable to add policy';
        setUploadState({ phase: 'error', message: msg });
        onToast('error', msg);
      }
    } catch (err) {
      window.clearTimeout(readingTimer);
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
    <div className="space-y-8">
      {/* Header */}
      <header className="space-y-2">
        <h1 className="font-display text-[32px] sm:text-[40px] font-semibold leading-[1.12] tracking-[-0.025em] text-[var(--pg-text-primary)]">
          Policies
        </h1>
        <p className="text-[15.5px] sm:text-[16.5px] text-[var(--pg-text-secondary)]">
          Browse your company policies or upload a new PDF.
        </p>
      </header>

      {/* Compact Frosted-Glass Drag & Drop Upload Area */}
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
            ? 'border-[var(--pg-primary)] bg-[var(--pg-accent-soft)] scale-[1.005]'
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
                ? 'border-[var(--pg-primary)] bg-[var(--pg-primary)] text-[var(--pg-primary-fg)] -translate-y-0.5 scale-105'
                : 'border-[var(--pg-border-subtle)] bg-[var(--pg-accent-soft)] text-[var(--pg-primary)]'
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
            <h2 className="font-display text-[17px] font-semibold text-[var(--pg-text-primary)]">
              {uploadState.phase === 'uploading'
                ? 'Uploading…'
                : uploadState.phase === 'reading'
                  ? 'Reading document…'
                  : uploadState.phase === 'added'
                    ? uploadState.message
                    : uploadState.phase === 'error'
                      ? 'Unable to add policy'
                      : 'Drop policy PDFs here'}
            </h2>
            <p className="text-[13.5px] text-[var(--pg-text-secondary)]">
              {uploadState.phase === 'error'
                ? uploadState.message
                : uploadState.phase === 'added'
                  ? 'Your policy is ready for future checks.'
                  : 'PDF files only.'}
            </p>
          </div>

          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="pg-btn inline-flex items-center justify-center rounded-xl bg-[var(--pg-primary)] px-5 py-2.5 min-h-[44px] text-[14px] font-semibold text-[var(--pg-primary-fg)] hover:bg-[var(--pg-primary-hover)] active:bg-[var(--pg-primary-pressed)] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Choose PDF files
          </button>
        </div>
      </section>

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
            <AlertCircle className="h-4.5 w-4.5 shrink-0" style={{ color: 'var(--pg-non-compliant)' }} aria-hidden="true" />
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
          {[0, 1, 2].map((n) => (
            <div
              key={n}
              className="pg-glass rounded-2xl p-5 h-[168px] animate-pulse"
              aria-hidden="true"
            />
          ))}
        </div>
      ) : documents.length === 0 ? (
        <section className="pg-glass rounded-2xl px-6 py-16 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--pg-accent-soft)] text-[var(--pg-primary)]">
            <FileText className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-[20px] font-semibold text-[var(--pg-text-primary)]">
              No policies added yet.
            </h2>
            <p className="text-[14.5px] text-[var(--pg-text-secondary)]">
              Upload a company policy PDF to get started.
            </p>
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="pg-btn inline-flex items-center justify-center rounded-xl bg-[var(--pg-primary)] px-5 py-2.5 min-h-[44px] text-[14px] font-semibold text-[var(--pg-primary-fg)] hover:bg-[var(--pg-primary-hover)] cursor-pointer"
          >
            Add Policy
          </button>
        </section>
      ) : (
        <section
          aria-label="Policy documents"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {documents.map((doc) => {
            const Icon = categoryIcon(doc.category);
            const menuOpen = openMenuId === doc.id;
            const isDeleting = deletingId === doc.id;

            return (
              <article
                key={doc.id}
                className={`pg-glass rounded-2xl p-5 flex flex-col justify-between gap-5 relative transition-all duration-200 ${
                  isDeleting ? 'opacity-50 pointer-events-none' : 'hover:border-[var(--pg-primary)]/35'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--pg-accent-soft)] text-[var(--pg-primary)] shrink-0">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>

                  {/* Three-dot action menu (Delete only) */}
                  <div className="relative" data-policy-menu>
                    <button
                      type="button"
                      aria-label={`Actions for ${doc.title}`}
                      aria-haspopup="menu"
                      aria-expanded={menuOpen}
                      onClick={() => setOpenMenuId((curr) => (curr === doc.id ? null : doc.id))}
                      className="pg-btn inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)] hover:bg-[var(--pg-divider)] cursor-pointer"
                    >
                      <MoreHorizontal className="h-4.5 w-4.5" aria-hidden="true" />
                    </button>

                    {menuOpen && (
                      <div
                        role="menu"
                        className="pg-glass-modal pg-animate-dropdown absolute right-0 top-10 z-20 min-w-[148px] rounded-xl p-1.5"
                      >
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

                <div className="space-y-2.5 min-w-0">
                  <div className="space-y-1">
                    <p className="text-[13px] font-medium text-[var(--pg-text-secondary)]">
                      {doc.category}
                    </p>
                    <h2 className="font-display text-[17px] font-semibold leading-[1.3] text-[var(--pg-text-primary)] line-clamp-2">
                      {doc.title}
                    </h2>
                  </div>

                  <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-[var(--pg-text-muted)]">
                    <span>
                      {doc.pageCount} {doc.pageCount === 1 ? 'page' : 'pages'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Updated {formatDate(doc.updatedAt)}</span>
                  </p>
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
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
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
                will be removed from your policies. Past checks that used it will stay in your history.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                ref={cancelBtnRef}
                type="button"
                onClick={closeDeleteDialog}
                className="pg-btn rounded-xl border border-[var(--pg-border-strong)] bg-[var(--pg-surface-elevated)] px-4 py-2.5 min-h-[42px] text-[14px] font-medium text-[var(--pg-text-primary)] hover:bg-[var(--pg-divider)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="pg-btn rounded-xl bg-[#B32D3B] hover:bg-[#992431] px-4 py-2.5 min-h-[42px] text-[14px] font-semibold text-white cursor-pointer"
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
