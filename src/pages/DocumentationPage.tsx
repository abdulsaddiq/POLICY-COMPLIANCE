import React, { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy } from 'lucide-react';
import type { OverviewResponse } from '../types';

const TOC_ITEMS = [
  { id: 'overview', label: 'Overview & Problem' },
  { id: 'architecture', label: 'Architecture Diagram' },
  { id: 'stack', label: 'Technology Stack' },
  { id: 'verdict-rules', label: 'Verdict Rules' },
  { id: 'security', label: 'Security & Privacy' },
  { id: 'commands', label: 'Launch Commands' },
  { id: 'faq', label: 'FAQ & Limitations' },
];

const FAQS = [
  {
    q: 'Why does this build run on Node.js/Express + React instead of Python/Streamlit?',
    a: 'AI Studio serves web applications on Node.js at port 3000. All core RAG capabilities—PDF extraction, overlapping clause chunking, persistent SQLite vector caching, hybrid dense + BM25 retrieval, deterministic reranking, live Gemini Interactions API assessment, strict verbatim citation verification, and the 30-case evaluation suite—are implemented end-to-end inside this runtime.',
  },
  {
    q: 'Can PolicyGuard AI approve expenses or grant waivers automatically?',
    a: 'No. PolicyGuard AI is a decision-support assistant. Every assessment is strictly advisory, displays exact policy clauses for human verification, and explicitly states that a person retains final approval authority.',
  },
  {
    q: 'What happens to past assessments when a policy PDF is updated or deleted?',
    a: 'Historical assessment records keep immutable evidence snapshots of the clauses cited at the time of evaluation. Any saved assessment referencing a modified or deleted policy is automatically flagged as outdated.',
  },
  {
    q: 'Are scanned or image-only PDFs supported?',
    a: 'No. OCR is out of scope. Scanned or empty pages are detected during ingestion and reported transparently as partial or failed ingestion warnings.',
  },
];

export function DocumentationPage({
  overview,
  onToast,
}: {
  overview: OverviewResponse | null;
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  async function copyCommand(id: string, cmd: string) {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(id);
      onToast('info', 'Command copied to clipboard.');
      window.setTimeout(() => setCopiedCmd((c) => (c === id ? null : c)), 1600);
    } catch {
      onToast('error', 'Clipboard access was blocked.');
    }
  }

  return (
    <div className="space-y-8">
      <header className="space-y-2 border-b border-[var(--pg-divider)] pb-6">
        <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)]">
          Knowledge Centre
        </div>
        <h1 className="font-serif text-[32px] sm:text-[38px] font-medium leading-[1.12] text-[var(--pg-text-primary)]">
          Documentation
        </h1>
        <p className="text-[15px] text-[var(--pg-text-secondary)] max-w-2xl leading-relaxed">
          System architecture, RAG workflow, verdict priority rules, security boundaries, launch
          commands, and transparent operational limitations.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[210px_minmax(0,1fr)] gap-8 items-start">
        {/* Sticky Editorial TOC */}
        <nav
          aria-label="Documentation sections"
          className="hidden lg:block sticky top-24 space-y-1 border-l border-[var(--pg-divider)] pl-4"
        >
          <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--pg-text-muted)] pb-1.5">
            On this page
          </div>
          {TOC_ITEMS.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="block py-1 text-[13px] text-[var(--pg-text-secondary)] hover:text-[var(--pg-primary)] transition-colors"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Main Content */}
        <div className="space-y-8 min-w-0">
          <section id="overview" className="pg-paper rounded-lg p-6 space-y-3 scroll-mt-24">
            <h2 className="font-serif text-2xl font-medium text-[var(--pg-text-primary)]">
              Overview & Problem Statement
            </h2>
            <p className="text-[14.5px] text-[var(--pg-text-secondary)] leading-relaxed">
              Employees routinely face ambiguous policy questions across travel caps, expenses, data
              handling, procurement approvals, and remote work. Manually searching lengthy PDFs is
              slow and error-prone. PolicyGuard AI automates policy lookup using Retrieval-Augmented
              Generation (RAG) to return an evidence-backed verdict, exact clause quotations, page
              references, and practical next steps.
            </p>
          </section>

          <section id="architecture" className="pg-paper rounded-lg p-6 space-y-4 scroll-mt-24">
            <h2 className="font-serif text-2xl font-medium text-[var(--pg-text-primary)]">
              RAG Architecture Diagram
            </h2>
            <div className="overflow-x-auto">
              <svg
                viewBox="0 0 900 210"
                className="w-full min-w-[660px] h-auto"
                role="img"
                aria-label="PolicyGuard AI RAG data flow diagram"
              >
                <defs>
                  <marker id="pgArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                    <path d="M0,0 L8,4 L0,8 Z" fill="var(--pg-primary)" />
                  </marker>
                </defs>
                {/* Ingestion Row */}
                {[
                  { x: 12, label: 'Policy PDFs', sub: 'Validation · SHA-256' },
                  { x: 192, label: 'Text Extractor', sub: '1-based pages' },
                  { x: 372, label: 'Clause Chunker', sub: 'Overlapping rules' },
                  { x: 552, label: 'Embedder', sub: 'gemini-embedding-2', accent: true },
                  { x: 732, label: 'SQLite Store', sub: 'WAL + Vector Cache', dark: true },
                ].map((n, i) => (
                  <g key={n.label}>
                    <rect
                      x={n.x}
                      y="18"
                      width="152"
                      height="62"
                      rx="6"
                      fill={
                        n.dark
                          ? 'var(--pg-code-bg)'
                          : n.accent
                            ? 'var(--pg-compliant-bg)'
                            : 'var(--pg-surface-elevated)'
                      }
                      stroke={
                        n.dark
                          ? 'var(--pg-primary)'
                          : n.accent
                            ? 'var(--pg-compliant)'
                            : 'var(--pg-border)'
                      }
                      strokeWidth="1.25"
                    />
                    <text
                      x={n.x + 76}
                      y="44"
                      textAnchor="middle"
                      fontSize="12.5"
                      fontWeight="600"
                      fill={
                        n.dark
                          ? 'var(--pg-code-fg)'
                          : n.accent
                            ? 'var(--pg-compliant)'
                            : 'var(--pg-text-primary)'
                      }
                    >
                      {n.label}
                    </text>
                    <text
                      x={n.x + 76}
                      y="62"
                      textAnchor="middle"
                      fontSize="10"
                      fill={n.dark ? 'var(--pg-code-muted)' : 'var(--pg-text-secondary)'}
                    >
                      {n.sub}
                    </text>
                    {i < 4 && (
                      <line
                        x1={n.x + 152}
                        y1="49"
                        x2={n.x + 178}
                        y2="49"
                        stroke="var(--pg-accent)"
                        strokeWidth="1.5"
                        markerEnd="url(#pgArrow)"
                      />
                    )}
                  </g>
                ))}

                {/* Query Row */}
                <line
                  x1="808"
                  y1="80"
                  x2="808"
                  y2="104"
                  stroke="var(--pg-accent)"
                  strokeWidth="1.25"
                  strokeDasharray="4 3"
                />
                <line
                  x1="808"
                  y1="104"
                  x2="268"
                  y2="104"
                  stroke="var(--pg-accent)"
                  strokeWidth="1.25"
                  strokeDasharray="4 3"
                />
                <line
                  x1="268"
                  y1="104"
                  x2="268"
                  y2="124"
                  stroke="var(--pg-accent)"
                  strokeWidth="1.25"
                  strokeDasharray="4 3"
                  markerEnd="url(#pgArrow)"
                />

                {[
                  { x: 12, label: 'Proposal Input', sub: 'Validate & decompose' },
                  { x: 192, label: 'Hybrid Search', sub: 'Cosine + BM25 Top-K' },
                  { x: 372, label: 'Reranker', sub: 'Limits & exceptions' },
                  {
                    x: 552,
                    label: 'Gemini Assess',
                    sub: overview?.config.geminiModel ?? 'gemini-helium',
                    accent: true,
                  },
                  { x: 732, label: 'Cite Validator', sub: 'Verbatim + schema', dark: true },
                ].map((n, i) => (
                  <g key={n.label}>
                    <rect
                      x={n.x}
                      y="128"
                      width="152"
                      height="62"
                      rx="6"
                      fill={
                        n.dark
                          ? 'var(--pg-sidebar)'
                          : n.accent
                            ? 'var(--pg-compliant-bg)'
                            : 'var(--pg-surface-elevated)'
                      }
                      stroke={
                        n.dark
                          ? 'var(--pg-accent)'
                          : n.accent
                            ? 'var(--pg-compliant)'
                            : 'var(--pg-border)'
                      }
                      strokeWidth="1.25"
                    />
                    <text
                      x={n.x + 76}
                      y="154"
                      textAnchor="middle"
                      fontSize="12.5"
                      fontWeight="600"
                      fill={
                        n.dark
                          ? 'var(--pg-code-fg)'
                          : n.accent
                            ? 'var(--pg-compliant)'
                            : 'var(--pg-text-primary)'
                      }
                    >
                      {n.label}
                    </text>
                    <text
                      x={n.x + 76}
                      y="172"
                      textAnchor="middle"
                      fontSize="10"
                      fill={n.dark ? 'var(--pg-code-muted)' : 'var(--pg-text-secondary)'}
                    >
                      {n.sub}
                    </text>
                    {i < 4 && (
                      <line
                        x1={n.x + 152}
                        y1="159"
                        x2={n.x + 178}
                        y2="159"
                        stroke="var(--pg-accent)"
                        strokeWidth="1.5"
                        markerEnd="url(#pgArrow)"
                      />
                    )}
                  </g>
                ))}
              </svg>
            </div>
          </section>

          <section id="stack" className="pg-paper rounded-lg p-6 space-y-3 scroll-mt-24">
            <h2 className="font-serif text-2xl font-medium text-[var(--pg-text-primary)]">
              Technology Stack & Design System
            </h2>
            <ul className="space-y-2 text-[14px] text-[var(--pg-text-secondary)] leading-relaxed">
              <li>
                <strong className="text-[var(--pg-text-primary)]">Frontend:</strong> React 19, Vite 8,
                Tailwind CSS v4, Terracotta, Ink &amp; Paper design system (`Fraunces`, `Plus Jakarta Sans`,
                `IBM Plex Mono`).
              </li>
              <li>
                <strong className="text-[var(--pg-text-primary)]">Backend & Persistence:</strong>{' '}
                Express 4 on Node.js v22 with built-in <code className="font-mono text-xs">node:sqlite</code>{' '}
                (WAL mode, foreign keys enforced).
              </li>
              <li>
                <strong className="text-[var(--pg-text-primary)]">PDF Processing:</strong>{' '}
                <code className="font-mono text-xs">pdfjs-dist</code> (page-accurate extraction) and{' '}
                <code className="font-mono text-xs">pdf-lib</code> (integrity & sample generation).
              </li>
              <li>
                <strong className="text-[var(--pg-text-primary)]">AI Models:</strong>{' '}
                <code className="font-mono text-xs">@google/genai</code> using{' '}
                <code className="font-mono text-xs">{overview?.config.geminiEmbeddingModel ?? 'gemini-embedding-2'}</code>{' '}
                and <code className="font-mono text-xs">{overview?.config.geminiModel ?? 'gemini-helium'}</code>{' '}
                via the Interactions API (<code className="font-mono text-xs">store: false</code>).
              </li>
            </ul>
          </section>

          <section id="verdict-rules" className="pg-paper rounded-lg p-6 space-y-3 scroll-mt-24">
            <h2 className="font-serif text-2xl font-medium text-[var(--pg-text-primary)]">
              Compliance Verdict Priority Rules
            </h2>
            <ol className="list-decimal pl-5 space-y-2 text-[14px] text-[var(--pg-text-secondary)] leading-relaxed">
              <li>
                <strong style={{ color: 'var(--pg-non-compliant)' }}>Non-Compliant:</strong> An
                explicit prohibition or mandatory policy limit is violated with no approval pathway.
              </li>
              <li>
                <strong style={{ color: 'var(--pg-approval)' }}>Requires Approval:</strong> Formal
                pre-approval is missing, a decisive fact is absent, or available evidence is
                insufficient or conflicting.
              </li>
              <li>
                <strong style={{ color: 'var(--pg-compliant)' }}>Compliant:</strong> Affirmative
                cited evidence supports every proposed action and all conditions are met. Silence
                never qualifies as approval.
              </li>
            </ol>
          </section>

          <section id="security" className="pg-paper rounded-lg p-6 space-y-3 scroll-mt-24">
            <h2 className="font-serif text-2xl font-medium text-[var(--pg-text-primary)]">
              Security, Privacy & Scope
            </h2>
            <p className="text-[14px] text-[var(--pg-text-secondary)] leading-relaxed">
              Submitted proposals and retrieved policy excerpts are fenced inside XML delimiters
              (<code className="font-mono text-xs">&lt;untrusted_proposal&gt;</code>,{' '}
              <code className="font-mono text-xs">&lt;policy_evidence&gt;</code>) to resist prompt
              injection. API keys remain strictly server-side. Note that this instance runs in{' '}
              <strong className="text-[var(--pg-text-primary)]">private single-user demo mode</strong>{' '}
              without authentication or RBAC; do not expose it publicly without adding an
              identity-aware proxy or full auth layer.
            </p>
          </section>

          <section id="commands" className="pg-paper rounded-lg p-6 space-y-3 scroll-mt-24">
            <h2 className="font-serif text-2xl font-medium text-[var(--pg-text-primary)]">
              Launch & Verification Commands
            </h2>
            {[
              { id: 'dev', label: 'Start dev server', cmd: 'npm run dev' },
              { id: 'build', label: 'Build production bundle', cmd: 'npm run build' },
              { id: 'test', label: 'Run unit test suite', cmd: 'npm test' },
              { id: 'lint', label: 'TypeScript check', cmd: 'npm run lint' },
            ].map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-md border border-[var(--pg-divider)] bg-[var(--pg-code-bg)] px-4 py-2.5 text-[var(--pg-code-fg)]"
              >
                <div className="min-w-0">
                  <div className="text-[10.5px] font-mono uppercase tracking-wider text-[var(--pg-code-muted)]">
                    {item.label}
                  </div>
                  <code className="font-mono text-xs text-[var(--pg-code-accent)]">{item.cmd}</code>
                </div>
                <button
                  type="button"
                  onClick={() => void copyCommand(item.id, item.cmd)}
                  className="inline-flex items-center gap-1 rounded border border-white/15 px-2.5 py-1 text-[11px] font-mono text-[var(--pg-code-fg)] hover:bg-white/10 cursor-pointer shrink-0"
                >
                  {copiedCmd === item.id ? (
                    <Check className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  )}
                  {copiedCmd === item.id ? 'Copied' : 'Copy'}
                </button>
              </div>
            ))}
          </section>

          <section id="faq" className="pg-paper rounded-lg overflow-hidden scroll-mt-24">
            <div className="px-6 py-4 border-b border-[var(--pg-divider)]">
              <h2 className="font-serif text-2xl font-medium text-[var(--pg-text-primary)]">
                Frequently Asked Questions
              </h2>
            </div>
            <div className="divide-y divide-[var(--pg-divider)]">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-[var(--pg-surface-elevated)] transition-colors cursor-pointer"
                    >
                      <span className="text-sm font-semibold text-[var(--pg-text-primary)]">
                        {item.q}
                      </span>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 text-[var(--pg-text-muted)] shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[var(--pg-text-muted)] shrink-0" aria-hidden="true" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="px-6 pb-4 text-[13.5px] text-[var(--pg-text-secondary)] leading-relaxed">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
