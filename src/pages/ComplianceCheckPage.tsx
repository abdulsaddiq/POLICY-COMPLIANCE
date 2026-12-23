import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  FileText,
  FolderOpen,
  RotateCcw,
  ShieldCheck,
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
import type {
  AssessmentRecord,
  OverviewResponse,
  PageId,
  PipelineTrace,
  PolicyDocument,
} from '../types';

const EXAMPLE_ACTIONS: Array<{
  id: string;
  category: string;
  label: string;
  proposal: string;
  exampleIndex?: number;
}> = [
  {
    id: 'ex-travel',
    category: 'Travel',
    label: 'Domestic Chicago trip ($205/night)',
    proposal:
      'Booking a 2-night domestic trip through the corporate travel portal with a 2.5-hour Economy flight and a hotel in Chicago at $205 USD per night pre-tax. Total estimated trip cost is $1,180 USD and my budget center has funds available.',
    exampleIndex: 0,
  },
  {
    id: 'ex-security',
    category: 'Data Sharing',
    label: 'Personal USB & public AI chatbot',
    proposal:
      'I plan to copy our unreleased financial forecast spreadsheet onto my personal unencrypted USB flash drive and also paste customer PII rows into a free public consumer AI chatbot to clean formatting.',
    exampleIndex: 1,
  },
  {
    id: 'ex-expense',
    category: 'Expense Approval',
    label: 'London hotel ($395/night) & dinner',
    proposal:
      'For a 3-night client summit in London (High-Cost Tier), I want to book a hotel at $395 USD per night pre-tax and host 3 external clients for dinner totaling $480 USD ($160 USD per attendee). I have not yet submitted pre-approval.',
    exampleIndex: 2,
  },
  {
    id: 'ex-remote',
    category: 'Remote Work',
    label: '3-week international remote work',
    proposal:
      'I would like to work remotely from Portugal for 3 weeks next month while attending all core team meetings. I have not yet requested approval from my manager, HR, or IT Security.',
  },
  {
    id: 'ex-procurement',
    category: 'Procurement',
    label: 'Single-bid $18,000 software vendor',
    proposal:
      'I want to sign a $18,000 USD annual contract with a new analytics SaaS vendor using only one quote without a competitive bid or InfoSec review, starting next week.',
  },
];

const PIPELINE_STAGES = [
  { key: 'validate', label: 'Understanding proposal' },
  { key: 'search', label: 'Searching policy documents' },
  { key: 'retrieve', label: 'Retrieving relevant clauses' },
  { key: 'rerank', label: 'Reranking evidence' },
  { key: 'assess', label: 'Evaluating compliance' },
  { key: 'verify', label: 'Verifying citations' },
  { key: 'prepare', label: 'Preparing assessment' },
];

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export function ComplianceCheckPage({
  overview,
  onNavigate,
  onAssessmentSaved,
  onToast,
}: {
  overview: OverviewResponse | null;
  onNavigate: (page: PageId) => void;
  onAssessmentSaved: (trace: PipelineTrace) => void;
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [proposal, setProposal] = useState('');
  const [loading, setLoading] = useState(false);
  const [activeStageIdx, setActiveStageIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [trace, setTrace] = useState<PipelineTrace | null>(null);
  const [expandedEvidence, setExpandedEvidence] = useState<Record<number, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [policies, setPolicies] = useState<PolicyDocument[]>([]);
  const [recentChecks, setRecentChecks] = useState<AssessmentRecord[]>([]);

  const noPolicies = overview !== null && overview.policyCount === 0 && !overview.isSeeding;

  // Load real supporting context once per mount / policy change
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.listPolicies().catch(() => ({ documents: [] as PolicyDocument[] })),
      api.listHistory({}).catch(() => ({ assessments: [] as AssessmentRecord[] })),
    ]).then(([polRes, histRes]) => {
      if (cancelled) return;
      setPolicies(polRes.documents);
      setRecentChecks(histRes.assessments.slice(0, 4));
    });
    return () => {
      cancelled = true;
    };
  }, [overview?.policyCount, overview?.assessmentCount]);

  // Honest qualitative stage progression while server request runs (stops before final stage)
  useEffect(() => {
    if (!loading) return;
    setActiveStageIdx(0);
    const t1 = window.setTimeout(() => setActiveStageIdx(1), 650);
    const t2 = window.setTimeout(() => setActiveStageIdx(2), 1450);
    const t3 = window.setTimeout(() => setActiveStageIdx(3), 2400);
    const t4 = window.setTimeout(() => setActiveStageIdx(4), 3400);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
    };
  }, [loading]);

  async function runCheck(textOverride?: string) {
    const input = (textOverride ?? proposal).trim();
    if (textOverride !== undefined) {
      setProposal(textOverride);
    }

    if (input.length === 0) {
      setError('Describe the action you plan to take before checking compliance.');
      return;
    }

    setError(null);
    setTrace(null);
    setExpandedEvidence({});
    setLoading(true);

    try {
      const result = await api.assessProposal(input);
      setActiveStageIdx(PIPELINE_STAGES.length - 1);
      setTrace(result);
      // Open first citation automatically for immediate evidence inspection
      if (result.assessment.citations.length > 0) {
        setExpandedEvidence({ 0: true });
      }
      onAssessmentSaved(result);
      onToast('success', `Assessment completed: ${result.assessment.verdict}`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to complete the compliance check right now. Please try again.';
      setError(msg);
      onToast('error', msg);
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !loading) {
      e.preventDefault();
      void runCheck();
    }
  }

  async function copyText(id: string, text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      onToast('info', `${label} copied to clipboard.`);
      window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      onToast('error', 'Clipboard access was blocked by the browser.');
    }
  }

  function handleCopyAssessment() {
    if (!trace) return;
    const cites = trace.assessment.citations
      .map((c) => `- ${c.document} (p.${c.page}, ${c.clause}): "${c.exact_quote}"`)
      .join('\n');
    const summary = [
      `PolicyGuard AI Assessment`,
      `Verdict: ${trace.assessment.verdict}`,
      `Proposal: ${trace.proposal}`,
      `Reasoning: ${trace.assessment.reasoning}`,
      `Next Step: ${trace.assessment.recommended_next_step}`,
      trace.assessment.required_approver
        ? `Required Approver: ${trace.assessment.required_approver}`
        : '',
      cites ? `\nCitations:\n${cites}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    void copyText('assessment', summary, 'Assessment summary');
  }

  const lastIndexedDate =
    policies.length > 0
      ? policies
          .map((p) => p.updatedAt)
          .sort()
          .reverse()[0]
      : null;

  const verdictStyle = trace ? verdictTokens(trace.assessment.verdict) : null;

  return (
    <div className="space-y-8">
      {/* Editorial page header */}
      <header className="space-y-2 border-b border-[var(--pg-divider)] pb-6">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)]">
          <span>Decision Workspace</span>
          {overview?.config.promptVersion && (
            <>
              <span className="text-[var(--pg-border)]" aria-hidden="true">
                ·
              </span>
              <span>Prompt {overview.config.promptVersion}</span>
            </>
          )}
        </div>
        <h1 className="font-serif text-[32px] sm:text-[38px] font-medium leading-[1.12] text-[var(--pg-text-primary)]">
          Check a proposal
        </h1>
        <p className="text-[15px] text-[var(--pg-text-secondary)] max-w-2xl leading-relaxed">
          Describe your proposed action to see how it aligns with your organization’s policies.
          Every verdict is paired with verified clause citations and a practical next step.
        </p>
      </header>

      {/* Main asymmetric 2-column layout */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_316px] gap-8 items-start">
        {/* Primary Decision Column */}
        <div className="space-y-6 min-w-0">
          {noPolicies && (
            <div
              role="alert"
              style={{
                borderColor: 'var(--pg-approval-border)',
                backgroundColor: 'var(--pg-approval-bg)',
              }}
              className="rounded-lg border p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
            >
              <div className="flex items-start gap-3">
                <AlertCircle
                  className="h-5 w-5 shrink-0 mt-0.5"
                  style={{ color: 'var(--pg-approval)' }}
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <h2 className="font-sans text-sm font-semibold text-[var(--pg-text-primary)]">
                    No policy documents indexed yet
                  </h2>
                  <p className="text-[13px] text-[var(--pg-text-secondary)]">
                    Upload at least one readable policy PDF in Policy Library before running an assessment.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('policy_library')}
                className="pg-btn inline-flex items-center justify-center gap-2 rounded-md bg-[var(--pg-primary)] px-4 py-2 text-xs font-semibold text-[var(--pg-primary-fg)] hover:bg-[var(--pg-primary-hover)] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                Open Policy Library
              </button>
            </div>
          )}

          {/* Document-style Proposal Editor */}
          <section className="pg-paper rounded-lg overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-[var(--pg-divider)] bg-[var(--pg-surface-elevated)]">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--pg-text-primary)]">
                <FileText className="h-3.5 w-3.5 text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)]" aria-hidden="true" />
                <label htmlFor="proposal-editor">Proposal Statement</label>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-[11px] tabular-nums text-[var(--pg-text-muted)]">
                  {proposal.length} / 4000
                </span>
                {proposal.length > 0 && !loading && (
                  <button
                    type="button"
                    onClick={() => {
                      setProposal('');
                      setError(null);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)] cursor-pointer"
                    aria-label="Clear proposal text"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="p-5 space-y-4">
              <textarea
                id="proposal-editor"
                rows={5}
                value={proposal}
                onChange={(e) => {
                  setProposal(e.target.value);
                  if (error) setError(null);
                }}
                onKeyDown={handleKeyDown}
                maxLength={4000}
                placeholder="I would like to claim ₹7,500 for a business trip without prior manager approval."
                className="w-full rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface)] px-4 py-3 text-[15px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] leading-relaxed resize-y focus:border-[var(--pg-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--pg-focus)]/20 transition-[border-color,box-shadow] duration-150"
              />

              {/* Interactive Example Actions */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--pg-text-muted)]">
                  Sample Scenarios
                </div>
                <div className="flex flex-wrap gap-2">
                  {EXAMPLE_ACTIONS.map((ex) => {
                    const serverText =
                      ex.exampleIndex !== undefined
                        ? overview?.examples?.[ex.exampleIndex]?.proposal
                        : undefined;
                    return (
                      <button
                        key={ex.id}
                        type="button"
                        disabled={loading || noPolicies}
                        onClick={() => setProposal(serverText || ex.proposal)}
                        className="pg-btn inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-left rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--pg-text-primary)] hover:border-[var(--pg-accent)] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed leading-snug"
                      >
                        <span className="font-mono text-[10px] text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)] whitespace-nowrap">
                          {ex.category}
                        </span>
                        <span className="text-[var(--pg-border)] hidden sm:inline" aria-hidden="true">
                          ·
                        </span>
                        <span>{ex.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pt-3 border-t border-[var(--pg-divider)]">
                <p className="text-xs text-[var(--pg-text-secondary)] max-w-md leading-snug">
                  Submitted text and retrieved policy excerpts are processed by Google Gemini
                  (<span className="font-mono text-[11px]">store: false</span>). A person makes the final decision.
                </p>

                <button
                  type="button"
                  disabled={loading || noPolicies}
                  onClick={() => void runCheck()}
                  className="pg-btn group inline-flex items-center justify-center gap-2 rounded-md bg-[var(--pg-primary)] px-6 py-2.5 text-[13.5px] font-semibold text-[var(--pg-primary-fg)] hover:bg-[var(--pg-primary-hover)] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed shadow-xs"
                >
                  <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{loading ? 'Assessing…' : 'Check compliance'}</span>
                  <ArrowRight
                    className="h-3.5 w-3.5 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>
          </section>

          {/* Error state (never disguised as a verdict) */}
          {error && !loading && (
            <div
              role="alert"
              style={{
                borderColor: 'var(--pg-non-compliant-border)',
                backgroundColor: 'var(--pg-non-compliant-bg)',
              }}
              className="pg-animate-result rounded-lg border p-5 flex items-start gap-3"
            >
              <AlertCircle
                className="h-5 w-5 shrink-0 mt-0.5"
                style={{ color: 'var(--pg-non-compliant)' }}
                aria-hidden="true"
              />
              <div className="space-y-1 flex-1 min-w-0">
                <h2 className="font-sans text-sm font-semibold text-[var(--pg-text-primary)]">
                  Assessment could not be completed
                </h2>
                <p className="text-[13px] text-[var(--pg-text-secondary)] leading-relaxed">
                  {error}
                </p>
              </div>
            </div>
          )}

          {/* Honest Live Stage Timeline */}
          {loading && (
            <section
              aria-live="polite"
              className="pg-paper pg-animate-result rounded-lg p-6 space-y-5"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[var(--pg-divider)] pb-3">
                <div>
                  <h2 className="font-serif text-xl font-medium text-[var(--pg-text-primary)]">
                    Reviewing policy evidence
                  </h2>
                  <p className="text-xs text-[var(--pg-text-secondary)] mt-0.5">
                    Running live retrieval, reranking, and citation verification against your indexed library.
                  </p>
                </div>
                <span className="font-mono text-[11px] text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)] pg-stage-pulse">
                  In progress
                </span>
              </div>

              <ol className="space-y-2.5">
                {PIPELINE_STAGES.map((stage, idx) => {
                  const done = idx < activeStageIdx;
                  const active = idx === activeStageIdx;
                  return (
                    <li
                      key={stage.key}
                      className={`flex items-center gap-3 rounded-md px-3 py-2 text-[13px] transition-colors duration-200 ${
                        active
                          ? 'bg-[var(--pg-surface-elevated)] border border-[var(--pg-accent)]/45 text-[var(--pg-text-primary)] font-semibold'
                          : done
                            ? 'text-[var(--pg-text-secondary)]'
                            : 'text-[var(--pg-text-muted)]'
                      }`}
                    >
                      <span className="flex h-5 w-5 items-center justify-center shrink-0">
                        {done ? (
                          <Check
                            className="h-4 w-4"
                            style={{ color: 'var(--pg-compliant)' }}
                            aria-hidden="true"
                          />
                        ) : active ? (
                          <span
                            className="h-2.5 w-2.5 rounded-full pg-stage-pulse"
                            style={{ backgroundColor: 'var(--pg-accent)' }}
                            aria-hidden="true"
                          />
                        ) : (
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-[var(--pg-border)]"
                            aria-hidden="true"
                          />
                        )}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--pg-text-muted)] w-5">
                        0{idx + 1}
                      </span>
                      <span className="flex-1">{stage.label}</span>
                      {done && (
                        <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--pg-compliant)]">
                          Done
                        </span>
                      )}
                      {active && (
                        <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)]">
                          Active
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          )}

          {/* Compliance Result Experience */}
          {trace && verdictStyle && !loading && (
            <section
              aria-live="polite"
              className="pg-animate-result rounded-lg border overflow-hidden shadow-sm"
              style={{ borderColor: verdictStyle.border, backgroundColor: 'var(--pg-surface)' }}
            >
              {/* Verdict Header Band */}
              <div
                className="p-6 border-b flex flex-col sm:flex-row sm:items-start gap-5"
                style={{ backgroundColor: verdictStyle.bg, borderColor: verdictStyle.border }}
              >
                <VerdictSeal verdict={trace.assessment.verdict} />
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      style={{ color: verdictStyle.fg }}
                      className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em]"
                    >
                      {verdictStyle.stampLabel}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[var(--pg-text-secondary)]">
                      {trace.savedAssessmentId} · {trace.timings.totalMs} ms
                    </span>
                  </div>
                  <h2
                    style={{ color: verdictStyle.fg }}
                    className="font-serif text-[28px] sm:text-[32px] font-medium leading-tight"
                  >
                    {trace.assessment.verdict}
                  </h2>
                  <p className="text-[15px] text-[var(--pg-text-primary)] leading-relaxed">
                    {trace.assessment.reasoning}
                  </p>
                </div>
              </div>

              {/* Structured Distinction: Next Action / Approver / Missing Information */}
              <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6 border-b border-[var(--pg-divider)]">
                <div className="space-y-1.5">
                  <h3 className="text-[11px] font-mono font-semibold uppercase tracking-[0.12em] text-[var(--pg-text-muted)]">
                    Recommended Next Step
                  </h3>
                  <p className="text-[14.5px] font-medium text-[var(--pg-text-primary)] leading-relaxed">
                    {trace.assessment.recommended_next_step}
                  </p>
                </div>

                <div className="space-y-4">
                  {trace.assessment.required_approver && (
                    <div className="space-y-1">
                      <h3 className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.12em] text-[var(--pg-text-muted)]">
                        <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Required Approver
                      </h3>
                      <p className="text-sm font-semibold text-[var(--pg-text-primary)]">
                        {trace.assessment.required_approver}
                      </p>
                    </div>
                  )}

                  {trace.assessment.missing_information.length > 0 && (
                    <div className="space-y-1">
                      <h3 className="text-[11px] font-mono font-semibold uppercase tracking-[0.12em] text-[var(--pg-text-muted)]">
                        Missing Information
                      </h3>
                      <ul className="list-disc pl-4 space-y-1 text-[13.5px] text-[var(--pg-text-secondary)]">
                        {trace.assessment.missing_information.map((m, i) => (
                          <li key={i}>{m}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>

              {/* Interactive Policy Evidence Inspection */}
              <div className="p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="inline-flex items-center gap-2 font-sans text-sm font-semibold text-[var(--pg-text-primary)]">
                    <Bookmark className="h-4 w-4 text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)]" aria-hidden="true" />
                    <span>Supporting Policy Evidence ({trace.assessment.citations.length})</span>
                  </h3>
                  <span className="font-mono text-[11px] text-[var(--pg-text-muted)]">
                    Verified against indexed chunks
                  </span>
                </div>

                {trace.assessment.citations.length === 0 ? (
                  <div className="rounded-md border border-dashed border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] p-4 text-[13px] text-[var(--pg-text-secondary)]">
                    No matching policy clause was cited for this verdict. Consult your policy owner or compliance team before proceeding.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {trace.assessment.citations.map((cit, idx) => {
                      const snap = trace.selectedEvidence.find((e) => e.chunk_id === cit.chunk_id);
                      const isOpen = !!expandedEvidence[idx];
                      const copyKey = `cit-${idx}`;
                      return (
                        <article
                          key={`${cit.chunk_id}-${idx}`}
                          className="rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] overflow-hidden"
                        >
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            onClick={() =>
                              setExpandedEvidence((prev) => ({ ...prev, [idx]: !prev[idx] }))
                            }
                            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--pg-bg-secondary)]/60 transition-colors cursor-pointer"
                          >
                            <div className="min-w-0 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                              <span className="text-[13px] font-semibold text-[var(--pg-text-primary)] truncate">
                                {cit.document}
                              </span>
                              <span className="font-mono text-[11px] text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)]">
                                p.{cit.page}
                              </span>
                              <span className="font-mono text-[11px] text-[var(--pg-text-secondary)]">
                                {cit.clause}
                              </span>
                              {snap && (
                                <span className="font-mono text-[10px] text-[var(--pg-text-muted)] border border-[var(--pg-divider)] rounded px-1.5 py-0.5 tabular-nums">
                                  rerank {snap.reranker_score.toFixed(3)}
                                </span>
                              )}
                            </div>
                            {isOpen ? (
                              <ChevronUp className="h-4 w-4 text-[var(--pg-text-secondary)] shrink-0" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="h-4 w-4 text-[var(--pg-text-secondary)] shrink-0" aria-hidden="true" />
                            )}
                          </button>

                          {isOpen && (
                            <div className="px-4 pb-4 pt-3 border-t border-[var(--pg-divider)] bg-[var(--pg-surface)] space-y-3">
                              <blockquote className="border-l-2 border-[var(--pg-accent)] pl-4 text-[13.5px]">
                                {snap ? (
                                  <HighlightedQuoteText text={snap.text} quote={cit.exact_quote} />
                                ) : (
                                  <p className="text-[var(--pg-text-primary)] leading-relaxed">
                                    “{cit.exact_quote}”
                                  </p>
                                )}
                              </blockquote>
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] font-mono text-[var(--pg-text-muted)]">
                                <span>
                                  Chunk {cit.chunk_id}
                                  {snap ? ` · Rank #${snap.initial_rank} → #${snap.rerank_rank}` : ''}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void copyText(
                                      copyKey,
                                      `"${cit.exact_quote}" — ${cit.document}, p.${cit.page}, ${cit.clause}`,
                                      'Citation'
                                    )
                                  }
                                  className="inline-flex items-center gap-1 text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)] cursor-pointer"
                                >
                                  {copiedId === copyKey ? (
                                    <Check className="h-3 w-3" aria-hidden="true" />
                                  ) : (
                                    <Copy className="h-3 w-3" aria-hidden="true" />
                                  )}
                                  <span>{copiedId === copyKey ? 'Copied' : 'Copy citation'}</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}

                {/* Working Result Actions */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[var(--pg-divider)]">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyAssessment}
                      className="pg-btn inline-flex items-center gap-1.5 rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--pg-text-primary)] hover:border-[var(--pg-accent)] cursor-pointer"
                    >
                      {copiedId === 'assessment' ? (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      Copy assessment
                    </button>

                    <button
                      type="button"
                      onClick={() => onNavigate('rag_pipeline')}
                      className="pg-btn inline-flex items-center gap-1.5 rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--pg-text-primary)] hover:border-[var(--pg-accent)] cursor-pointer"
                    >
                      <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                      Inspect in RAG Pipeline
                    </button>

                    <button
                      type="button"
                      onClick={() => onNavigate('history')}
                      className="pg-btn inline-flex items-center gap-1.5 rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--pg-text-primary)] hover:border-[var(--pg-accent)] cursor-pointer"
                    >
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      View history
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setTrace(null);
                      setExpandedEvidence({});
                      setProposal('');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--pg-primary)] hover:underline cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Check another proposal
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>

        {/* Supporting Context Column (Real Live Data Only) */}
        <aside className="space-y-5">
          {/* Active Knowledge Base Snapshot */}
          <section className="pg-surface-elevated rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--pg-divider)] pb-3">
              <h2 className="font-serif text-[18px] font-medium text-[var(--pg-text-primary)]">
                Active Policy Base
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('policy_library')}
                className="text-[11px] font-semibold text-[var(--pg-primary)] hover:underline cursor-pointer"
              >
                Manage
              </button>
            </div>

            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-[var(--pg-text-muted)]">Indexed PDFs</dt>
                <dd className="font-mono text-lg font-semibold tabular-nums text-[var(--pg-text-primary)] mt-0.5">
                  {overview?.policyCount ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--pg-text-muted)]">Policy Chunks</dt>
                <dd className="font-mono text-lg font-semibold tabular-nums text-[var(--pg-text-primary)] mt-0.5">
                  {overview?.chunkCount ?? '—'}
                </dd>
              </div>
              <div className="col-span-2 pt-2 border-t border-[var(--pg-divider)]">
                <dt className="text-[var(--pg-text-muted)]">Last indexed</dt>
                <dd className="font-mono text-[12px] text-[var(--pg-text-primary)] mt-0.5">
                  {lastIndexedDate ? formatDate(lastIndexedDate) : 'No documents yet'}
                </dd>
              </div>
            </dl>

            {policies.length > 0 && (
              <ul className="space-y-1.5 pt-2 border-t border-[var(--pg-divider)]">
                {policies.slice(0, 5).map((doc) => (
                  <li
                    key={doc.id}
                    className="flex items-center justify-between gap-2 text-xs text-[var(--pg-text-secondary)]"
                  >
                    <span className="truncate">{doc.title}</span>
                    <span className="font-mono text-[10px] text-[var(--pg-text-muted)] shrink-0 tabular-nums">
                      {doc.pageCount}p
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Recent Saved Assessments */}
          <section className="pg-surface-elevated rounded-lg p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--pg-divider)] pb-3">
              <h2 className="font-serif text-[18px] font-medium text-[var(--pg-text-primary)]">
                Recent Checks
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="text-[11px] font-semibold text-[var(--pg-primary)] hover:underline cursor-pointer"
              >
                Archive
              </button>
            </div>

            {recentChecks.length === 0 ? (
              <p className="text-xs text-[var(--pg-text-muted)] leading-relaxed">
                Completed compliance assessments will appear here with quick verdict context.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--pg-divider)]">
                {recentChecks.map((rec) => (
                  <li key={rec.id} className="py-2.5 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <VerdictIndicator verdict={rec.verdict} size="sm" />
                      <span className="font-mono text-[10px] text-[var(--pg-text-muted)]">
                        {formatDate(rec.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--pg-text-secondary)] line-clamp-2 leading-snug">
                      {rec.proposal}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
