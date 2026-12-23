import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FileText,
  FileUp,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import type { ConsistencyReport, IngestOutcome, PolicyDocument } from '../types';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export function PolicyLibraryPage({
  onChanged,
  onToast,
}: {
  onChanged: () => void;
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [documents, setDocuments] = useState<PolicyDocument[]>([]);
  const [consistency, setConsistency] = useState<ConsistencyReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState<string>('Ready for upload');
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [sortBy, setSortBy] = useState<'updated' | 'title' | 'pages'>('updated');
  const [inspectDoc, setInspectDoc] = useState<PolicyDocument | null>(null);
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState<PolicyDocument | null>(null);
  const [outcomes, setOutcomes] = useState<IngestOutcome[]>([]);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function refresh() {
    setError(null);
    try {
      const data = await api.listPolicies();
      setDocuments(data.documents);
      setConsistency(data.consistency);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load policy documents.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    if (!inspectDoc && !confirmDeleteDoc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInspectDoc(null);
        setConfirmDeleteDoc(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inspectDoc, confirmDeleteDoc]);

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setUploading(true);
    setUploadStage(`Validating & indexing ${files.length} PDF${files.length > 1 ? 's' : ''}…`);
    setError(null);
    setOutcomes([]);

    try {
      const res = await api.uploadPolicies(files);
      setOutcomes(res.outcomes);
      setDocuments(res.documents);
      setConsistency(res.consistency);
      setUploadStage('Completed');
      onChanged();
      const addedCount = res.outcomes.filter((o) => o.status === 'indexed' || o.status === 'partial').length;
      if (addedCount > 0) {
        onToast('success', `Indexed ${addedCount} policy document${addedCount > 1 ? 's' : ''}.`);
      } else {
        onToast('info', 'Upload processed. Review outcome details below.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setError(msg);
      setUploadStage('Failed');
      onToast('error', msg);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleReindex(doc: PolicyDocument) {
    setBusyDocId(doc.id);
    setError(null);
    try {
      const res = await api.reindexPolicy(doc.id);
      setDocuments(res.documents);
      setConsistency(res.consistency);
      onChanged();
      onToast('success', `Re-indexed “${doc.title}”.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Re-index failed.';
      setError(msg);
      onToast('error', msg);
    } finally {
      setBusyDocId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDeleteDoc) return;
    const target = confirmDeleteDoc;
    setConfirmDeleteDoc(null);
    setBusyDocId(target.id);
    setError(null);

    try {
      const res = await api.deletePolicy(target.id);
      setDocuments(res.documents);
      setConsistency(res.consistency);
      if (inspectDoc?.id === target.id) setInspectDoc(null);
      onChanged();
      onToast(
        'info',
        `Removed “${target.title}”. ${res.outdatedCount} saved check${res.outdatedCount === 1 ? '' : 's'} marked outdated.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete policy.';
      setError(msg);
      onToast('error', msg);
    } finally {
      setBusyDocId(null);
    }
  }

  const categories = useMemo(() => {
    const set = new Set<string>();
    documents.forEach((d) => set.add(d.category));
    return Array.from(set).sort();
  }, [documents]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents
      .filter((d) => {
        if (categoryFilter && d.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          d.title.toLowerCase().includes(q) ||
          d.filename.toLowerCase().includes(q) ||
          d.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'title') return a.title.localeCompare(b.title);
        if (sortBy === 'pages') return b.pageCount - a.pageCount;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [documents, search, categoryFilter, sortBy]);

  return (
    <div className="space-y-7">
      {/* Header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[var(--pg-divider)] pb-6">
        <div className="space-y-2">
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)]">
            Document Repository
          </div>
          <h1 className="font-serif text-[32px] sm:text-[38px] font-medium leading-[1.12] text-[var(--pg-text-primary)]">
            Policy Library
          </h1>
          <p className="text-[15px] text-[var(--pg-text-secondary)] max-w-2xl leading-relaxed">
            Upload, inspect, re-index, and retire corporate policy PDFs. Deleted documents preserve
            historical assessment snapshots and mark affected checks as outdated.
          </p>
        </div>

        {consistency && (
          <div className="pg-surface-elevated rounded-md px-3.5 py-2.5 text-xs font-mono tabular-nums text-[var(--pg-text-secondary)] flex items-center gap-3 shrink-0 self-start sm:self-auto">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full"
                style={{
                  backgroundColor: consistency.ok
                    ? 'var(--pg-compliant)'
                    : 'var(--pg-non-compliant)',
                }}
                aria-hidden="true"
              />
              {consistency.ok ? 'Store consistent' : 'Check integrity'}
            </span>
            <span className="text-[var(--pg-border)]" aria-hidden="true">
              |
            </span>
            <span>{consistency.documentCount} docs</span>
            <span className="text-[var(--pg-border)]" aria-hidden="true">
              |
            </span>
            <span>{consistency.chunkCount} chunks</span>
          </div>
        )}
      </header>

      {/* Drag & Drop Upload Zone */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          void handleFiles(e.dataTransfer.files);
        }}
        className={`pg-paper rounded-lg p-6 sm:p-8 border-2 border-dashed transition-colors ${
          dragActive
            ? 'border-[var(--pg-accent)] bg-[var(--pg-surface-elevated)]'
            : 'border-[var(--pg-border)]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          multiple
          className="sr-only"
          id="policy-pdf-upload"
          onChange={(e) => void handleFiles(e.target.files)}
        />
        <div className="flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left">
          <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)] shrink-0">
            {uploading ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : (
              <FileUp className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div className="flex-1 space-y-1">
            <h2 className="font-serif text-xl font-medium text-[var(--pg-text-primary)]">
              {uploading ? 'Processing policy upload…' : 'Add policy PDF documents'}
            </h2>
            <p className="text-[13px] text-[var(--pg-text-secondary)]">
              Drag and drop readable PDF files here, or browse from your device. Status:{' '}
              <span className="font-mono text-[12px] text-[var(--pg-text-primary)]">
                {dragActive ? 'Drop files to upload' : uploadStage}
              </span>
            </p>
          </div>
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="pg-btn inline-flex items-center gap-2 rounded-md bg-[var(--pg-primary)] px-4 py-2.5 text-xs font-semibold text-[var(--pg-primary-fg)] hover:bg-[var(--pg-primary-hover)] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Choose PDF files
          </button>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          style={{
            borderColor: 'var(--pg-non-compliant-border)',
            backgroundColor: 'var(--pg-non-compliant-bg)',
          }}
          className="rounded-lg border p-4 flex items-start gap-2.5 text-[13px] text-[var(--pg-text-primary)]"
        >
          <AlertCircle
            className="h-4 w-4 shrink-0 mt-0.5"
            style={{ color: 'var(--pg-non-compliant)' }}
            aria-hidden="true"
          />
          <span>{error}</span>
        </div>
      )}

      {outcomes.length > 0 && (
        <section className="pg-surface-elevated rounded-lg p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-mono uppercase tracking-[0.1em] text-[var(--pg-text-muted)]">
            <span>Ingestion Outcomes</span>
            <button
              type="button"
              onClick={() => setOutcomes([])}
              className="text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
          <ul className="divide-y divide-[var(--pg-divider)] text-[13px]">
            {outcomes.map((o, i) => (
              <li key={`${o.filename}-${i}`} className="py-2 flex flex-col gap-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-[var(--pg-text-primary)] truncate">
                    {o.filename}
                  </span>
                  <span
                    className="font-mono text-[11px] font-semibold uppercase"
                    style={{
                      color:
                        o.status === 'indexed'
                          ? 'var(--pg-compliant)'
                          : o.status === 'partial'
                            ? 'var(--pg-approval)'
                            : o.status === 'failed'
                              ? 'var(--pg-non-compliant)'
                              : 'var(--pg-info)',
                    }}
                  >
                    {o.status.replace(/_/g, ' ')}
                  </span>
                </div>
                {o.error && <span className="text-xs text-[var(--pg-non-compliant)]">{o.error}</span>}
                {o.warnings.map((w, wi) => (
                  <span key={wi} className="text-xs text-[var(--pg-approval)]">
                    {w}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Search, Filter & Sort Toolbar */}
      <section className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 min-w-0">
          <Search
            className="h-4 w-4 text-[var(--pg-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search policy documents"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by title, filename, or category…"
            className="w-full rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface)] pl-10 pr-3 py-2 text-[13.5px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] focus:border-[var(--pg-focus)] focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface)] px-3 py-2 text-xs font-medium text-[var(--pg-text-primary)] focus:border-[var(--pg-focus)] focus:outline-none"
        >
          <option value="">All categories</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        <select
          aria-label="Sort policies"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'updated' | 'title' | 'pages')}
          className="rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface)] px-3 py-2 text-xs font-medium text-[var(--pg-text-primary)] focus:border-[var(--pg-focus)] focus:outline-none"
        >
          <option value="updated">Sort: Recently updated</option>
          <option value="title">Sort: Alphabetical</option>
          <option value="pages">Sort: Most pages</option>
        </select>
      </section>

      {/* Architectural Document Table */}
      <section className="pg-paper rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-sm text-[var(--pg-text-secondary)] flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading policy repository…
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <FileText className="h-8 w-8 text-[var(--pg-text-muted)] mx-auto" aria-hidden="true" />
            <h2 className="font-serif text-xl font-medium text-[var(--pg-text-primary)]">
              No matching policies
            </h2>
            <p className="text-sm text-[var(--pg-text-secondary)]">
              {search || categoryFilter
                ? 'Try clearing your search or category filter.'
                : 'Upload a policy PDF above to start building your knowledge base.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] border-collapse">
              <thead className="bg-[var(--pg-surface-elevated)] border-b border-[var(--pg-divider)] text-[11px] font-mono uppercase tracking-[0.09em] text-[var(--pg-text-muted)]">
                <tr>
                  <th className="py-3 px-4">Document</th>
                  <th className="py-3 px-4 whitespace-nowrap">Category</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Pages</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Chunks</th>
                  <th className="py-3 px-4 whitespace-nowrap">Updated</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--pg-divider)]">
                {filtered.map((doc) => {
                  const isBusy = busyDocId === doc.id;
                  const statusColor =
                    doc.status === 'indexed'
                      ? 'var(--pg-compliant)'
                      : doc.status === 'partial'
                        ? 'var(--pg-approval)'
                        : 'var(--pg-non-compliant)';
                  return (
                    <tr
                      key={doc.id}
                      className="hover:bg-[var(--pg-surface-elevated)]/70 transition-colors"
                    >
                      <td className="py-3.5 px-4 max-w-sm">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <FileText
                            className="h-4 w-4 text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)] shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--pg-text-primary)] truncate">
                              {doc.title}
                            </div>
                            <div className="font-mono text-[11px] text-[var(--pg-text-muted)] truncate">
                              {doc.filename} · {formatBytes(doc.sizeBytes)}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-[var(--pg-text-secondary)]">
                        {doc.category}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[var(--pg-text-primary)]">
                        {doc.pageCount}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[var(--pg-text-primary)]">
                        {doc.chunkCount}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[12px] text-[var(--pg-text-secondary)] whitespace-nowrap">
                        {formatDate(doc.updatedAt)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          style={{ color: statusColor }}
                          className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {doc.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setInspectDoc(doc)}
                            title="View document details"
                            aria-label={`Inspect ${doc.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--pg-text-secondary)] hover:bg-[var(--pg-bg-secondary)] hover:text-[var(--pg-text-primary)] cursor-pointer"
                          >
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleReindex(doc)}
                            title="Re-index policy"
                            aria-label={`Re-index ${doc.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--pg-text-secondary)] hover:bg-[var(--pg-bg-secondary)] hover:text-[var(--pg-text-primary)] disabled:opacity-40 cursor-pointer"
                          >
                            {isBusy ? (
                              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            ) : (
                              <RefreshCw className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteDoc(doc)}
                            title="Delete policy"
                            aria-label={`Delete ${doc.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--pg-non-compliant)] hover:bg-[var(--pg-non-compliant-bg)] disabled:opacity-40 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Document Info Drawer */}
      {inspectDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="policy-info-title"
          className="fixed inset-0 z-[70] flex justify-end"
        >
          <div
            onClick={() => setInspectDoc(null)}
            className="fixed inset-0 bg-black/45 backdrop-blur-xs"
            aria-hidden="true"
          />
          <aside className="pg-glass-modal pg-animate-drawer relative z-10 h-full w-full max-w-md flex flex-col border-l border-[var(--pg-border)]">
            <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-[var(--pg-divider)]">
              <h2
                id="policy-info-title"
                className="font-serif text-xl font-medium text-[var(--pg-text-primary)] truncate"
              >
                Document Details
              </h2>
              <button
                type="button"
                aria-label="Close document details"
                onClick={() => setInspectDoc(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--pg-text-secondary)] hover:bg-[var(--pg-bg-secondary)] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-[13px]">
              <div className="space-y-1">
                <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)]">
                  {inspectDoc.category} · {inspectDoc.origin}
                </div>
                <h3 className="font-serif text-xl font-medium text-[var(--pg-text-primary)] leading-snug">
                  {inspectDoc.title}
                </h3>
              </div>

              <dl className="divide-y divide-[var(--pg-divider)] border-y border-[var(--pg-divider)]">
                {[
                  { k: 'Document ID', v: inspectDoc.id, mono: true },
                  { k: 'Filename', v: inspectDoc.filename, mono: true },
                  { k: 'File size', v: formatBytes(inspectDoc.sizeBytes), mono: true },
                  { k: 'Pages extracted', v: `${inspectDoc.extractedPageCount} / ${inspectDoc.pageCount}`, mono: true },
                  { k: 'Indexed chunks', v: String(inspectDoc.chunkCount), mono: true },
                  { k: 'Effective date', v: inspectDoc.effectiveDate ?? 'Not specified', mono: true },
                  { k: 'Last updated', v: formatDate(inspectDoc.updatedAt), mono: false },
                  { k: 'SHA-256 fingerprint', v: `${inspectDoc.sha256.slice(0, 16)}…`, mono: true },
                ].map((row) => (
                  <div key={row.k} className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-[var(--pg-text-secondary)]">{row.k}</dt>
                    <dd
                      className={`text-right text-[var(--pg-text-primary)] break-all ${
                        row.mono ? 'font-mono text-[11.5px]' : ''
                      }`}
                    >
                      {row.v}
                    </dd>
                  </div>
                ))}
              </dl>

              {inspectDoc.warnings.length > 0 && (
                <div
                  style={{
                    borderColor: 'var(--pg-approval-border)',
                    backgroundColor: 'var(--pg-approval-bg)',
                  }}
                  className="rounded-md border p-3.5 text-xs space-y-1 text-[var(--pg-text-primary)]"
                >
                  <div className="font-semibold">Ingestion Warnings</div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {inspectDoc.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = inspectDoc;
                    setInspectDoc(null);
                    void handleReindex(target);
                  }}
                  className="pg-btn flex-1 inline-flex items-center justify-center gap-2 rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] px-3 py-2 text-xs font-semibold text-[var(--pg-text-primary)] cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Re-index
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = inspectDoc;
                    setInspectDoc(null);
                    setConfirmDeleteDoc(target);
                  }}
                  style={{ color: 'var(--pg-non-compliant)', borderColor: 'var(--pg-non-compliant-border)' }}
                  className="pg-btn flex-1 inline-flex items-center justify-center gap-2 rounded-md border bg-[var(--pg-non-compliant-bg)] px-3 py-2 text-xs font-semibold cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Confirmation Dialog */}
      {confirmDeleteDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-heading"
          onClick={() => setConfirmDeleteDoc(null)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="pg-glass-modal pg-animate-modal w-full max-w-md rounded-lg p-6 space-y-4"
          >
            <h2
              id="confirm-delete-heading"
              className="font-serif text-2xl font-medium text-[var(--pg-text-primary)]"
            >
              Remove policy document?
            </h2>
            <p className="text-[13.5px] text-[var(--pg-text-secondary)] leading-relaxed">
              <strong className="text-[var(--pg-text-primary)]">“{confirmDeleteDoc.title}”</strong> will
              be removed from the active document library and search index. Historical assessments
              that cited it will remain archived and clearly marked as outdated.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteDoc(null)}
                className="pg-btn rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] px-4 py-2 text-xs font-semibold text-[var(--pg-text-primary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="pg-btn rounded-md bg-[#A33D46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8B3139] cursor-pointer"
              >
                Confirm delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
