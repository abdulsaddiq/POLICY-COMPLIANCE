import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Code2,
  Eye,
  Loader2,
  Minus,
  Play,
  RotateCcw,
} from 'lucide-react';
import { api } from '../api/client';
import { VerdictIndicator } from '../components/VerdictBadge';
import type { OverviewResponse, PipelineTrace } from '../types';

const STAGES: Array<{
  id: string;
  short: string;
  title: string;
  simpleDesc: string;
  techDesc: string;
  phase: 'ingest' | 'query' | 'verdict';
}> = [
  {
    id: 'pdf',
    short: 'Policy PDF',
    title: 'Policy PDF Ingestion',
    simpleDesc: 'Approved company PDFs are uploaded and checked for integrity before storage.',
    techDesc: 'Validates %PDF- signature, EOF marker, SHA-256 fingerprint, and rejects empty or corrupted files.',
    phase: 'ingest',
  },
  {
    id: 'extract',
    short: 'Extraction',
    title: 'Page-Aware Text Extraction',
    simpleDesc: 'Text is read page by page so every quote remembers its exact page number.',
    techDesc: 'pdfjs-dist reconstructs reading order with 1-based page provenance and detects empty/scanned pages.',
    phase: 'ingest',
  },
  {
    id: 'chunk',
    short: 'Chunking',
    title: 'Semantic Clause Chunking',
    simpleDesc: 'Long policies are split into readable overlapping sections preserving rules and exceptions.',
    techDesc: 'Structure-aware splitter detects numbered clauses and preserves overlap boundaries across adjacent blocks.',
    phase: 'ingest',
  },
  {
    id: 'embed',
    short: 'Embedding',
    title: 'Embedding Generation',
    simpleDesc: 'Each policy section is converted into meaning-based coordinates for smart search.',
    techDesc: 'gemini-embedding-2 produces 3,072-dim dense vectors cached in SQLite embedding_cache.',
    phase: 'ingest',
  },
  {
    id: 'store',
    short: 'Vector Store',
    title: 'Persistent SQLite Index',
    simpleDesc: 'Policies, chunks, and vectors are saved permanently so searches are instant.',
    techDesc: 'Native node:sqlite (WAL + foreign keys) stores documents, chunks, embeddings, and assessment snapshots.',
    phase: 'ingest',
  },
  {
    id: 'proposal',
    short: 'Proposal',
    title: 'Proposal Decomposition',
    simpleDesc: 'Multi-part employee questions are broken into focused topics to avoid missing a rule.',
    techDesc: 'Input validator strips control chars, rejects non-proposals, and splits multi-action clauses into sub-queries.',
    phase: 'query',
  },
  {
    id: 'retrieve',
    short: 'Retrieval',
    title: 'Hybrid Semantic Retrieval',
    simpleDesc: 'Combines meaning similarity and exact keyword matching to pull relevant clauses.',
    techDesc: 'Dense cosine similarity fused with BM25 lexical scoring returns Top-K candidate chunks per sub-query.',
    phase: 'query',
  },
  {
    id: 'rerank',
    short: 'Reranking',
    title: 'Deterministic Pairwise Reranking',
    simpleDesc: 'Promotes clauses with exact monetary limits, exceptions, and approval wording to the top.',
    techDesc: 'Scores cosine, BM25, numeric/boundary matches, phrase matches, clause bonuses, and negation signals.',
    phase: 'query',
  },
  {
    id: 'gemini',
    short: 'Gemini',
    title: 'Grounded Gemini Assessment',
    simpleDesc: 'Reads only the top matching policy excerpts and writes a plain-language decision.',
    techDesc: 'Interactions API (store: false) with XML data fences resisting prompt injection and low thinking effort.',
    phase: 'verdict',
  },
  {
    id: 'validate',
    short: 'Citations',
    title: 'Programmatic Citation Validation',
    simpleDesc: 'Double-checks every quoted sentence word for word against the original PDF text.',
    techDesc: 'Zod schema + verbatim quote/chunk_id/page verifier. Triggers one automatic feedback retry on mismatch.',
    phase: 'verdict',
  },
  {
    id: 'verdict',
    short: 'Verdict',
    title: 'Final Evidence-Backed Verdict',
    simpleDesc: 'Delivers Compliant, Non-Compliant, or Requires Approval with a clear next step.',
    techDesc: 'Persists assessment record + immutable evidence snapshot for outdated-policy tracking and CSV export.',
    phase: 'verdict',
  },
];

export function RagPipelinePage({
  overview,
  initialTrace,
  onTraceUpdated,
}: {
  overview: OverviewResponse | null;
  initialTrace: PipelineTrace | null;
  onTraceUpdated: (trace: PipelineTrace) => void;
}) {
  const [proposal, setProposal] = useState(
    initialTrace?.proposal ??
      'During an international client trip to London, I want to book a $400 USD per night hotel pre-tax and paste customer emails into a free public AI chatbot to draft meeting notes.'
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [trace, setTrace] = useState<PipelineTrace | null>(initialTrace);
  const [selectedIdx, setSelectedIdx] = useState(initialTrace ? 7 : 0);
  const [technicalView, setTechnicalView] = useState(true);
  const [replaying, setReplaying] = useState(false);

  useEffect(() => {
    if (initialTrace && !trace) {
      setTrace(initialTrace);
      setProposal(initialTrace.proposal);
    }
  }, [initialTrace, trace]);

  // Animated visual replay strictly reusing the existing trace (zero extra Gemini calls)
  useEffect(() => {
    if (!replaying) return;
    const t = window.setInterval(() => {
      setSelectedIdx((prev) => {
        if (prev >= STAGES.length - 1) {
          setReplaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 620);
    return () => window.clearInterval(t);
  }, [replaying]);

  async function runInspection() {
    setLoading(true);
    setReplaying(false);
    setError(null);
    try {
      const result = await api.inspectPipeline(proposal, false);
      setTrace(result);
      onTraceUpdated(result);
      setSelectedIdx(5);
      setReplaying(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Pipeline walkthrough failed.');
    } finally {
      setLoading(false);
    }
  }

  function startReplay() {
    setSelectedIdx(0);
    setReplaying(true);
  }

  const activeStage = STAGES[selectedIdx] ?? STAGES[0];

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[var(--pg-divider)] pb-6">
        <div className="space-y-2">
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)]">
            Glass-Box Architecture
          </div>
          <h1 className="font-serif text-[32px] sm:text-[38px] font-medium leading-[1.12] text-[var(--pg-text-primary)]">
            RAG Pipeline
          </h1>
          <p className="text-[15px] text-[var(--pg-text-secondary)] max-w-2xl leading-relaxed">
            Explore every stage from raw policy PDF to verified verdict. Replaying the visualization
            reuses the existing trace without making extra Gemini API calls.
          </p>
        </div>

        {/* Simple vs Technical Toggle */}
        <div className="inline-flex items-center rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] p-0.5 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setTechnicalView(false)}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
              !technicalView
                ? 'bg-[var(--pg-primary)] text-[var(--pg-primary-fg)]'
                : 'text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)]'
            }`}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            Simple
          </button>
          <button
            type="button"
            onClick={() => setTechnicalView(true)}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
              technicalView
                ? 'bg-[var(--pg-primary)] text-[var(--pg-primary-fg)]'
                : 'text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)]'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            Technical
          </button>
        </div>
      </header>

      {/* Interactive 11-stage Flow Diagram */}
      <section className="pg-paper rounded-lg p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-mono uppercase tracking-[0.12em] text-[var(--pg-text-muted)]">
            Interactive Workflow · Stage {selectedIdx + 1} of {STAGES.length}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={selectedIdx === 0}
              onClick={() => {
                setReplaying(false);
                setSelectedIdx((i) => Math.max(0, i - 1));
              }}
              aria-label="Previous stage"
              className="pg-btn inline-flex items-center gap-1 rounded border border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--pg-text-primary)] disabled:opacity-40 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Prev
            </button>
            <button
              type="button"
              onClick={startReplay}
              className="pg-btn inline-flex items-center gap-1 rounded border border-[var(--pg-accent)]/60 bg-[var(--pg-surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)] cursor-pointer"
            >
              <RotateCcw className={`h-3.5 w-3.5 ${replaying ? 'animate-spin' : ''}`} aria-hidden="true" />
              Replay
            </button>
            <button
              type="button"
              disabled={selectedIdx === STAGES.length - 1}
              onClick={() => {
                setReplaying(false);
                setSelectedIdx((i) => Math.min(STAGES.length - 1, i + 1));
              }}
              aria-label="Next stage"
              className="pg-btn inline-flex items-center gap-1 rounded border border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--pg-text-primary)] disabled:opacity-40 cursor-pointer"
            >
              Next
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Stage Nodes */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
          {STAGES.map((stage, idx) => {
            const active = idx === selectedIdx;
            const passed = idx < selectedIdx;
            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => {
                  setReplaying(false);
                  setSelectedIdx(idx);
                }}
                className={`pg-btn text-left rounded-md border px-3 py-2.5 cursor-pointer relative ${
                  active
                    ? 'border-[var(--pg-accent)] bg-[var(--pg-surface-elevated)] shadow-xs'
                    : passed
                      ? 'border-[var(--pg-compliant-border)] bg-[var(--pg-compliant-bg)]/50'
                      : 'border-[var(--pg-divider)] bg-[var(--pg-surface)] hover:border-[var(--pg-border)]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 font-mono text-[10px] text-[var(--pg-text-muted)]">
                  <span>{String(idx + 1).padStart(2, '0')}</span>
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{
                      backgroundColor: active
                        ? 'var(--pg-accent)'
                        : passed
                          ? 'var(--pg-compliant)'
                          : 'var(--pg-border)',
                    }}
                    aria-hidden="true"
                  />
                </div>
                <div className="mt-1 text-xs font-semibold text-[var(--pg-text-primary)] truncate">
                  {stage.short}
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Stage Detail Card */}
        <div className="rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] p-5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-serif text-xl font-medium text-[var(--pg-text-primary)]">
              {selectedIdx + 1}. {activeStage.title}
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)] border border-[var(--pg-accent)]/40 rounded px-2 py-0.5">
              {activeStage.phase}
            </span>
          </div>
          <p className="text-[14px] text-[var(--pg-text-secondary)] leading-relaxed">
            {technicalView ? activeStage.techDesc : activeStage.simpleDesc}
          </p>
        </div>
      </section>

      {/* Run Non-Persistent Live Trace */}
      <section className="pg-surface-elevated rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="pipeline-trace-input" className="text-sm font-semibold text-[var(--pg-text-primary)]">
            Run Live Walkthrough Trace (non-persistent)
          </label>
          <span className="font-mono text-[11px] tabular-nums text-[var(--pg-text-muted)]">
            {overview?.config.geminiEmbeddingModel ?? 'gemini-embedding-2'} · Top-K{' '}
            {overview?.config.ragTopK ?? 14} → Final-K {overview?.config.ragFinalK ?? 6}
          </span>
        </div>
        <textarea
          id="pipeline-trace-input"
          rows={2}
          value={proposal}
          onChange={(e) => setProposal(e.target.value)}
          className="w-full rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface)] px-3.5 py-2.5 text-[13.5px] text-[var(--pg-text-primary)] focus:border-[var(--pg-focus)] focus:outline-none"
        />
        <div className="flex justify-end">
          <button
            type="button"
            disabled={loading}
            onClick={() => void runInspection()}
            className="pg-btn inline-flex items-center gap-2 rounded-md bg-[var(--pg-primary)] px-4 py-2 text-xs font-semibold text-[var(--pg-primary-fg)] hover:bg-[var(--pg-primary-hover)] disabled:opacity-50 cursor-pointer"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {loading ? 'Tracing live pipeline…' : 'Trace proposal'}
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
          className="rounded-lg border p-4 text-[13px] text-[var(--pg-text-primary)]"
        >
          {error}
        </div>
      )}

      {trace && (
        <div className="space-y-6">
          {/* Actual Measured Stage Timings */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Validate', value: `${trace.timings.validationMs} ms` },
              { label: 'Embed', value: `${trace.timings.embeddingMs} ms` },
              { label: 'Retrieve', value: `${trace.timings.retrievalMs} ms` },
              { label: 'Rerank', value: `${trace.timings.rerankingMs} ms` },
              { label: 'Gemini', value: `${trace.timings.llmMs} ms` },
              { label: 'Total', value: `${trace.timings.totalMs} ms` },
            ].map((item) => (
              <div key={item.label} className="pg-surface-elevated rounded-md p-3.5">
                <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--pg-text-muted)]">
                  {item.label}
                </div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--pg-text-primary)]">
                  {item.value}
                </div>
              </div>
            ))}
          </div>

          {/* Sub-queries */}
          <section className="pg-paper rounded-lg p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-xl font-medium text-[var(--pg-text-primary)]">
                Query Decomposition & Embeddings
              </h2>
              <span className="font-mono text-[11px] tabular-nums text-[var(--pg-text-muted)]">
                {trace.embeddingModel} · {trace.embeddingDimensions} dims
              </span>
            </div>
            <ol className="space-y-2">
              {trace.subQueries.map((q, i) => (
                <li
                  key={i}
                  className="rounded-md border border-[var(--pg-divider)] bg-[var(--pg-surface-elevated)] px-3.5 py-2 text-[13px] text-[var(--pg-text-primary)]"
                >
                  <span className="font-mono text-xs font-semibold text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)] mr-2.5">
                    Q{i + 1}
                  </span>
                  {q}
                </li>
              ))}
            </ol>
          </section>

          {/* Before & After Reranking Table */}
          <section className="pg-paper rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--pg-divider)] flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="font-serif text-xl font-medium text-[var(--pg-text-primary)]">
                Before vs. After Reranking ({trace.candidates.length} candidates)
              </h2>
              <span className="font-mono text-[11px] text-[var(--pg-text-muted)]">
                Scores are relative rankings, not probabilities
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12px] border-collapse">
                <thead className="bg-[var(--pg-surface-elevated)] border-b border-[var(--pg-divider)] font-mono uppercase text-[10.5px] tracking-wider text-[var(--pg-text-muted)]">
                  <tr>
                    <th className="py-2.5 px-4 whitespace-nowrap">Rank Shift</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Delta</th>
                    <th className="py-2.5 px-4">Document · Clause</th>
                    {technicalView && (
                      <>
                        <th className="py-2.5 px-4 text-right whitespace-nowrap">Cosine</th>
                        <th className="py-2.5 px-4 text-right whitespace-nowrap">BM25</th>
                        <th className="py-2.5 px-4 text-right whitespace-nowrap">Rerank</th>
                      </>
                    )}
                    <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--pg-divider)]">
                  {trace.candidates.slice(0, 14).map((c) => {
                    const delta = c.initialRank - c.rerankRank;
                    return (
                      <tr
                        key={c.chunkId}
                        className={c.selected ? 'bg-[var(--pg-compliant-bg)]/45' : ''}
                      >
                        <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap text-[var(--pg-text-primary)]">
                          #{c.initialRank} → <span className="font-semibold">#{c.rerankRank}</span>
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                          {delta > 0 ? (
                            <span
                              style={{ color: 'var(--pg-compliant)' }}
                              className="inline-flex items-center gap-0.5 font-semibold"
                            >
                              <ArrowUp className="h-3 w-3" aria-hidden="true" />+{delta}
                            </span>
                          ) : delta < 0 ? (
                            <span
                              style={{ color: 'var(--pg-non-compliant)' }}
                              className="inline-flex items-center gap-0.5 font-semibold"
                            >
                              <ArrowDown className="h-3 w-3" aria-hidden="true" />
                              {delta}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-[var(--pg-text-muted)]">
                              <Minus className="h-3 w-3" aria-hidden="true" />0
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 max-w-md">
                          <div className="font-semibold text-[var(--pg-text-primary)] truncate">
                            {c.documentName} · p.{c.pageNumber} · {c.sectionClause}
                          </div>
                          <div className="text-[var(--pg-text-secondary)] truncate">{c.heading}</div>
                        </td>
                        {technicalView && (
                          <>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[var(--pg-text-secondary)]">
                              {c.denseScore.toFixed(3)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[var(--pg-text-secondary)]">
                              {c.bm25Score.toFixed(2)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[var(--pg-text-primary)]">
                              {c.rerankerScore.toFixed(4)}
                            </td>
                          </>
                        )}
                        <td className="py-2.5 px-4 whitespace-nowrap font-mono text-[11px]">
                          {c.selected ? (
                            <span style={{ color: 'var(--pg-compliant)' }} className="font-semibold">
                              Selected
                            </span>
                          ) : (
                            <span className="text-[var(--pg-text-muted)]">Filtered</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Raw Validated JSON (Technical view) */}
          {technicalView && (
            <section className="pg-paper rounded-lg p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif text-xl font-medium text-[var(--pg-text-primary)]">
                  Validated Assessment Payload
                </h2>
                <VerdictIndicator verdict={trace.assessment.verdict} size="sm" />
              </div>
              <pre className="overflow-x-auto rounded-md bg-[var(--pg-code-bg)] text-[var(--pg-code-fg)] border border-[var(--pg-border)] p-4 text-xs font-mono leading-relaxed">
                {JSON.stringify(trace.assessment, null, 2)}
              </pre>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
