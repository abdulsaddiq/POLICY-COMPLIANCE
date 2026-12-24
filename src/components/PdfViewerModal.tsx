import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlertCircle,
  BookOpen,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  MessageSquarePlus,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import { api, getInMemoryAuthToken } from '../api/client';
import { classifyPolicyDomain, DOMAIN_META } from '../lib/policyDomains';
import type { PolicyDocument, PolicyTextPage } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type ViewerTab = 'pdf' | 'reader';

function formatDate(iso: string | null | undefined): string {
  if (!iso) return 'Not listed';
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

function PdfCanvasPage({
  pdfDoc,
  pageNumber,
  scale,
}: {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function draw() {
      setRendering(true);
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale });
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderTask = page.render({ canvas, canvasContext: ctx, viewport });
        await renderTask.promise;
        if (!cancelled) setRendering(false);
      } catch (err) {
        if (!cancelled && (err as { name?: string })?.name !== 'RenderingCancelledException') {
          setRendering(false);
        }
      }
    }

    void draw();
    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // Ignore cancellation race
      }
    };
  }, [pdfDoc, pageNumber, scale]);

  return (
    <div
      id={`pdf-page-${pageNumber}`}
      className="mx-auto w-fit max-w-full rounded-xl bg-white shadow-[0_6px_28px_-6px_rgba(30,25,22,0.22)] border border-[var(--pg-border-subtle)] overflow-hidden relative"
    >
      {rendering && (
        <div className="absolute inset-0 bg-white/80 flex items-center justify-center z-10 min-h-[260px]">
          <Loader2 className="h-5 w-5 animate-spin text-[var(--pg-accent)]" aria-hidden="true" />
        </div>
      )}
      <canvas ref={canvasRef} className="block max-w-full h-auto" />
      <div className="px-4 py-1.5 bg-[var(--pg-bg-secondary)] border-t border-[var(--pg-border-subtle)] flex items-center justify-between text-[11px] font-mono text-[var(--pg-text-secondary)]">
        <span>Page {pageNumber}</span>
        <span>{pdfDoc.numPages} total</span>
      </div>
    </div>
  );
}

export function PdfViewerModal({
  document: doc,
  initialPage = 1,
  onClose,
  onAskAbout,
  onToast,
}: {
  document: PolicyDocument;
  initialPage?: number;
  onClose: () => void;
  onAskAbout?: (doc: PolicyDocument) => void;
  onToast?: (tone: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [tab, setTab] = useState<ViewerTab>('pdf');
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pdfLoading, setPdfLoading] = useState(true);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 640) return 0.6;
    if (typeof window !== 'undefined' && window.innerWidth < 1024) return 0.95;
    return 1.2;
  });

  const [pages, setPages] = useState<PolicyTextPage[] | null>(null);
  const [loadingText, setLoadingText] = useState(false);
  const [textError, setTextError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [activePageJump, setActivePageJump] = useState<number>(Math.max(1, initialPage));

  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const rawFileUrl = api.policyFileUrl(doc.id);
  const domain = classifyPolicyDomain(doc);
  const domainMeta = DOMAIN_META[domain];
  const cleanTitle = doc.title.replace(/^SAMPLE\s+/i, '');

  // Escape & body scroll lock
  useEffect(() => {
    requestAnimationFrame(() => closeBtnRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = window.document.body.style.overflow;
    window.document.body.style.overflow = 'hidden';
    window.document.addEventListener('keydown', onKey);
    return () => {
      window.document.body.style.overflow = prevOverflow;
      window.document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  // Load real PDF bytes and render directly via pdfjs-dist (works everywhere — no browser plugin needed!)
  useEffect(() => {
    let cancelled = false;
    let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;
    setPdfLoading(true);
    setPdfError(null);
    setPdfDoc(null);

    let localBlobUrl: string | null = null;

    async function loadPdf() {
      try {
        const headers: Record<string, string> = {};
        const token = getInMemoryAuthToken();
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch(rawFileUrl, { credentials: 'include', headers });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('pdf')) throw new Error('Invalid PDF response');
        const data = await res.arrayBuffer();
        if (cancelled) return;

        localBlobUrl = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
        setBlobUrl(localBlobUrl);

        loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(data) });
        const loadedDoc = await loadingTask.promise;
        if (cancelled) {
          void loadingTask.destroy();
          return;
        }
        setPdfDoc(loadedDoc);
      } catch {
        if (!cancelled) {
          setPdfError("We couldn't render the PDF preview here. Try Reader View or download it.");
        }
      } finally {
        if (!cancelled) setPdfLoading(false);
      }
    }

    void loadPdf();
    return () => {
      cancelled = true;
      if (loadingTask) void loadingTask.destroy();
      if (localBlobUrl) URL.revokeObjectURL(localBlobUrl);
    };
  }, [rawFileUrl]);

  // Scroll to initial citation page once rendered
  useEffect(() => {
    if (!pdfDoc || tab !== 'pdf' || initialPage <= 1) return;
    const t = window.setTimeout(() => {
      const target = window.document.getElementById(`pdf-page-${initialPage}`);
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 240);
    return () => window.clearTimeout(t);
  }, [pdfDoc, tab, initialPage]);

  // Load formatted Reader View text in parallel
  useEffect(() => {
    let cancelled = false;
    setLoadingText(true);
    setTextError(null);
    api
      .getPolicyText(doc.id)
      .then((res) => {
        if (!cancelled) setPages(res.pages);
      })
      .catch(() => {
        if (!cancelled) setTextError("We couldn't load the formatted text for this policy.");
      })
      .finally(() => {
        if (!cancelled) setLoadingText(false);
      });
    return () => {
      cancelled = true;
    };
  }, [doc.id]);

  function jumpToPage(pg: number) {
    setActivePageJump(pg);
    if (tab === 'pdf') {
      const target = window.document.getElementById(`pdf-page-${pg}`);
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      const target = window.document.getElementById(`reader-page-${pg}`);
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  async function handleCopyFilename() {
    try {
      await navigator.clipboard.writeText(doc.filename);
      setCopied(true);
      onToast?.('info', 'File name copied.');
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      onToast?.('error', 'Could not copy file name.');
    }
  }

  async function handleDownloadPdf() {
    if (downloading) return;
    setDownloading(true);
    try {
      await api.downloadPolicyPdf(doc.id, doc.filename);
      onToast?.('success', 'PDF downloaded.');
    } catch {
      onToast?.('error', "Couldn't download this PDF right now. Please try again.");
    } finally {
      setDownloading(false);
    }
  }

  const totalPages = pdfDoc?.numPages ?? doc.pageCount;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-viewer-title"
      onClick={onClose}
      className="fixed inset-0 z-[75] flex items-center justify-center bg-[var(--pg-modal-scrim)] backdrop-blur-xs p-0 sm:p-4 md:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="pg-glass-modal pg-animate-modal w-full h-full sm:h-[90dvh] sm:max-w-[1040px] sm:rounded-[24px] flex flex-col overflow-hidden"
      >
        {/* Top terracotta-to-ink binding rule */}
        <div
          aria-hidden="true"
          className="h-1 w-full shrink-0"
          style={{
            background: 'linear-gradient(90deg, var(--pg-accent) 0%, var(--pg-primary) 100%)',
          }}
        />

        {/* Header */}
        <header className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[var(--pg-divider)] bg-[var(--pg-surface)] flex flex-col gap-3 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-xl shrink-0 border border-[var(--pg-border-subtle)]"
                style={{ backgroundColor: domainMeta.bg, color: domainMeta.fg }}
              >
                <FileText className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[12px]">
                  <span
                    style={{ backgroundColor: domainMeta.bg, color: domainMeta.fg }}
                    className="rounded-md px-2 py-0.5 font-semibold"
                  >
                    {domainMeta.label}
                  </span>
                  <span className="text-[var(--pg-text-secondary)] font-medium">{doc.category}</span>
                  <span aria-hidden="true" className="text-[var(--pg-text-muted)]">·</span>
                  <span className="text-[var(--pg-text-muted)]">
                    {totalPages} {totalPages === 1 ? 'page' : 'pages'}
                  </span>
                  {doc.effectiveDate && (
                    <>
                      <span aria-hidden="true" className="text-[var(--pg-text-muted)] hidden sm:inline">·</span>
                      <span className="text-[var(--pg-text-muted)] hidden sm:inline">
                        Effective {formatDate(doc.effectiveDate)}
                      </span>
                    </>
                  )}
                </div>
                <h2
                  id="pdf-viewer-title"
                  className="font-display text-[18px] sm:text-[21px] font-semibold leading-snug text-[var(--pg-text-primary)] line-clamp-2"
                >
                  {cleanTitle}
                </h2>
              </div>
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close PDF viewer"
              className="pg-btn inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--pg-border-subtle)] bg-[var(--pg-bg-secondary)]/70 text-[var(--pg-text-primary)] hover:border-[var(--pg-accent)]/50 cursor-pointer shrink-0"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {/* Interactive Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label="Document view mode"
                className="inline-flex items-center rounded-xl p-1 bg-[var(--pg-bg-secondary)] border border-[var(--pg-border-subtle)]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'pdf'}
                  onClick={() => setTab('pdf')}
                  className={`pg-chip inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-semibold cursor-pointer ${
                    tab === 'pdf'
                      ? 'bg-[var(--pg-surface-elevated)] text-[var(--pg-text-primary)] shadow-xs border border-[var(--pg-border-subtle)]'
                      : 'text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)]'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>PDF View</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'reader'}
                  onClick={() => setTab('reader')}
                  className={`pg-chip inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-semibold cursor-pointer ${
                    tab === 'reader'
                      ? 'bg-[var(--pg-surface-elevated)] text-[var(--pg-text-primary)] shadow-xs border border-[var(--pg-border-subtle)]'
                      : 'text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)]'
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reader View</span>
                </button>
              </div>

              {/* Page Jump Pills */}
              <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--pg-border-subtle)] bg-[var(--pg-bg-secondary)]/65 px-2 py-1">
                <span className="text-[11.5px] font-medium text-[var(--pg-text-muted)] mr-0.5">p.</span>
                {Array.from({ length: Math.min(totalPages, 8) }, (_, i) => i + 1).map((pg) => (
                  <button
                    key={pg}
                    type="button"
                    onClick={() => jumpToPage(pg)}
                    className={`pg-chip h-6 min-w-[24px] px-1.5 rounded-md font-mono text-[11.5px] font-semibold cursor-pointer ${
                      activePageJump === pg
                        ? 'bg-[var(--pg-accent)] text-[var(--pg-accent-fg)]'
                        : 'text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)] hover:bg-[var(--pg-surface-elevated)]'
                    }`}
                  >
                    {pg}
                  </button>
                ))}
              </div>

              {/* Zoom controls in PDF View */}
              {tab === 'pdf' && (
                <div className="hidden sm:inline-flex items-center gap-0.5 rounded-xl border border-[var(--pg-border-subtle)] bg-[var(--pg-bg-secondary)]/65 px-1.5 py-1">
                  <button
                    type="button"
                    aria-label="Zoom out"
                    disabled={zoom <= 0.6}
                    onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
                    className="pg-btn h-6 w-6 inline-flex items-center justify-center rounded-md text-[var(--pg-text-primary)] hover:bg-[var(--pg-surface-elevated)] disabled:opacity-40 cursor-pointer"
                  >
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <span className="font-mono text-[11.5px] tabular-nums w-10 text-center text-[var(--pg-text-secondary)]">
                    {Math.round((zoom / 1.2) * 100)}%
                  </span>
                  <button
                    type="button"
                    aria-label="Zoom in"
                    disabled={zoom >= 1.8}
                    onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
                    className="pg-btn h-6 w-6 inline-flex items-center justify-center rounded-md text-[var(--pg-text-primary)] hover:bg-[var(--pg-surface-elevated)] disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            {/* Utility Actions */}
            <div className="flex flex-wrap items-center gap-2">
              {onAskAbout && (
                <button
                  type="button"
                  onClick={() => onAskAbout(doc)}
                  className="pg-btn pg-btn-accent pg-tap-ring inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-semibold cursor-pointer whitespace-nowrap"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ask about policy</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleCopyFilename()}
                title="Copy file name"
                className="pg-btn inline-flex items-center gap-1.5 rounded-xl border border-[var(--pg-border-strong)] bg-[var(--pg-surface-elevated)] px-3 py-2 text-[13px] font-medium text-[var(--pg-text-primary)] hover:border-[var(--pg-accent)]/50 cursor-pointer"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5" style={{ color: 'var(--pg-compliant)' }} aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-[var(--pg-text-muted)]" aria-hidden="true" />
                )}
                <span className="hidden md:inline">{copied ? 'Copied' : 'Copy'}</span>
              </button>

              <button
                type="button"
                disabled={downloading}
                onClick={() => void handleDownloadPdf()}
                className="pg-btn inline-flex items-center gap-1.5 rounded-xl border border-[var(--pg-border-strong)] bg-[var(--pg-surface-elevated)] px-3 py-2 text-[13px] font-medium text-[var(--pg-text-primary)] hover:border-[var(--pg-primary)]/50 whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {downloading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--pg-primary)]" aria-hidden="true" />
                ) : (
                  <Download className="h-3.5 w-3.5 text-[var(--pg-primary)]" aria-hidden="true" />
                )}
                <span className="hidden md:inline">{downloading ? 'Saving…' : 'Download'}</span>
              </button>

              {blobUrl && (
                <a
                  href={blobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Open PDF in a new tab"
                  className="pg-btn inline-flex items-center gap-1.5 rounded-xl border border-[var(--pg-border-strong)] bg-[var(--pg-surface-elevated)] px-3 py-2 text-[13px] font-medium text-[var(--pg-text-primary)] hover:border-[var(--pg-primary)]/50 whitespace-nowrap"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-[var(--pg-primary)]" aria-hidden="true" />
                  <span className="hidden md:inline">Open tab</span>
                </a>
              )}
            </div>
          </div>
        </header>

        {/* Scrollable Paper Desk Viewport */}
        <div
          ref={scrollContainerRef}
          className="flex-1 min-h-0 overflow-y-auto bg-[var(--pg-bg-secondary)] px-3 sm:px-6 md:px-8 py-6 sm:py-8"
        >
          {tab === 'pdf' ? (
            <div className="space-y-6">
              {pdfLoading ? (
                <div className="py-24 flex flex-col items-center justify-center gap-3 text-[var(--pg-text-secondary)]">
                  <Loader2 className="h-7 w-7 animate-spin text-[var(--pg-accent)]" aria-hidden="true" />
                  <span className="text-[14px] font-medium">Rendering PDF pages…</span>
                </div>
              ) : pdfError ? (
                <div className="mx-auto max-w-md pg-surface rounded-2xl p-6 text-center space-y-4">
                  <AlertCircle className="h-8 w-8 mx-auto text-[var(--pg-accent)]" aria-hidden="true" />
                  <p className="text-[14.5px] text-[var(--pg-text-primary)]">{pdfError}</p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTab('reader')}
                      className="pg-btn pg-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[13.5px] font-semibold cursor-pointer"
                    >
                      <BookOpen className="h-4 w-4" aria-hidden="true" />
                      Open Reader View
                    </button>
                    <button
                      type="button"
                      disabled={downloading}
                      onClick={() => void handleDownloadPdf()}
                      className="pg-btn inline-flex items-center gap-1.5 rounded-xl border border-[var(--pg-border-strong)] bg-[var(--pg-surface-elevated)] px-4 py-2 text-[13.5px] font-semibold text-[var(--pg-text-primary)] cursor-pointer disabled:opacity-60"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      Download PDF
                    </button>
                  </div>
                </div>
              ) : pdfDoc ? (
                Array.from({ length: pdfDoc.numPages }, (_, i) => i + 1).map((pageNum) => (
                  <PdfCanvasPage
                    key={pageNum}
                    pdfDoc={pdfDoc}
                    pageNumber={pageNum}
                    scale={zoom}
                  />
                ))
              ) : null}
            </div>
          ) : (
            <div className="mx-auto max-w-[740px] space-y-6">
              {loadingText ? (
                <div className="py-16 flex flex-col items-center justify-center gap-3 text-[var(--pg-text-secondary)]">
                  <Loader2 className="h-6 w-6 animate-spin text-[var(--pg-accent)]" aria-hidden="true" />
                  <span className="text-[14px]">Preparing readable view…</span>
                </div>
              ) : textError ? (
                <div className="pg-surface rounded-2xl p-6 text-center space-y-3">
                  <p className="text-[14.5px] text-[var(--pg-text-primary)]">{textError}</p>
                  <button
                    type="button"
                    disabled={downloading}
                    onClick={() => void handleDownloadPdf()}
                    className="pg-btn pg-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[13.5px] font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Download PDF instead
                  </button>
                </div>
              ) : !pages || pages.length === 0 ? (
                <div className="pg-surface rounded-2xl p-8 text-center text-[var(--pg-text-secondary)]">
                  No extracted text is available for this document.
                </div>
              ) : (
                pages.map((page) => (
                  <article
                    key={page.pageNumber}
                    id={`reader-page-${page.pageNumber}`}
                    className="pg-surface rounded-2xl p-6 sm:p-8 space-y-5"
                  >
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--pg-divider)]">
                      <span
                        style={{ color: 'var(--pg-accent-dark)' }}
                        className="font-mono text-[11.5px] uppercase tracking-[0.12em] font-semibold"
                      >
                        Page {page.pageNumber} of {doc.pageCount}
                      </span>
                      <span className="text-[12px] text-[var(--pg-text-muted)] truncate">
                        {doc.filename}
                      </span>
                    </div>

                    <div className="space-y-5">
                      {page.sections.map((sec) => (
                        <div key={sec.chunkId} className="space-y-1.5">
                          {(sec.sectionClause || sec.heading) && (
                            <h3 className="font-display text-[17px] font-semibold text-[var(--pg-text-primary)] flex flex-wrap items-baseline gap-2">
                              {sec.sectionClause && (
                                <span
                                  style={{ color: 'var(--pg-primary)' }}
                                  className="font-mono text-[12px] font-semibold"
                                >
                                  {sec.sectionClause}
                                </span>
                              )}
                              {sec.heading && <span>{sec.heading}</span>}
                            </h3>
                          )}
                          <p className="text-[14.5px] leading-[1.72] text-[var(--pg-text-primary)] whitespace-pre-wrap">
                            {sec.text}
                          </p>
                        </div>
                      ))}
                    </div>
                  </article>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
