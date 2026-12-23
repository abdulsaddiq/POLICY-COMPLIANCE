import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  ChevronDown,
  FileText,
  Plane,
  RotateCcw,
  ShieldAlert,
  UserCheck,
  Utensils,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { HighlightedQuoteText, VerdictSeal, verdictTokens } from '../components/VerdictBadge';
import { friendlyCheckError } from '../lib/friendlyError';
import type { OverviewResponse, PageId, PipelineTrace } from '../types';

interface ExampleScenario {
  id: string;
  label: string;
  prompt: string;
  fallbackProposal: string;
  exampleIndex: number;
  Icon: typeof Plane;
}

const THREE_EXAMPLES: ExampleScenario[] = [
  {
    id: 'travel',
    label: 'Business travel',
    prompt: 'Can I book a hotel for $205 a night?',
    fallbackProposal:
      'Booking a 2-night domestic trip through the corporate travel portal with a 2.5-hour Economy flight and a hotel in Chicago at $205 USD per night pre-tax. Total estimated trip cost is $1,180 USD and my budget center has funds available.',
    exampleIndex: 0,
    Icon: Plane,
  },
  {
    id: 'security',
    label: 'Data security',
    prompt: 'Can I copy company files to my personal USB?',
    fallbackProposal:
      'I plan to copy our unreleased financial forecast spreadsheet onto my personal unencrypted USB flash drive and also paste customer PII rows into a free public consumer AI chatbot to clean formatting.',
    exampleIndex: 1,
    Icon: ShieldAlert,
  },
  {
    id: 'expenses',
    label: 'Client expenses',
    prompt: 'Can I spend $160 per guest on a client dinner?',
    fallbackProposal:
      'For a 3-night client summit in London (High-Cost Tier), I want to book a hotel at $395 USD per night pre-tax and host 3 external clients for dinner totaling $480 USD ($160 USD per attendee). I have not yet submitted pre-approval.',
    exampleIndex: 2,
    Icon: Utensils,
  },
];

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
  const [errorState, setErrorState] = useState<{
    message: string;
    action?: 'add_policy' | 'retry';
  } | null>(null);
  const [trace, setTrace] = useState<PipelineTrace | null>(null);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const inFlightRef = useRef(false);

  const hasText = proposal.trim().length > 0;
  const noPolicies = overview !== null && overview.policyCount === 0 && !overview.isSeeding;

  // Keep textarea comfortable height as text grows
  useEffect(() => {
    const el = textareaRef.current;
    if (!el || loading || trace) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(Math.max(el.scrollHeight, 128), 280);
    el.style.height = `${nextHeight}px`;
  }, [proposal, loading, trace]);

  async function submitCheck() {
    if (inFlightRef.current) return;

    const input = proposal.trim();
    if (!input) {
      setErrorState({ message: "Describe what you'd like to do first." });
      textareaRef.current?.focus();
      return;
    }

    inFlightRef.current = true;
    setErrorState(null);
    setTrace(null);
    setEvidenceOpen(false);
    setLoading(true);

    try {
      const result = await api.assessProposal(input);
      setTrace(result);
      onAssessmentSaved(result);
    } catch (err) {
      const friendly = friendlyCheckError(err);
      setErrorState(friendly);
      onToast('error', friendly.message);
    } finally {
      setLoading(false);
      inFlightRef.current = false;
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !loading) {
      e.preventDefault();
      void submitCheck();
    }
  }

  function handleExampleClick(ex: ExampleScenario) {
    if (loading) return;
    const serverProposal = overview?.examples?.[ex.exampleIndex]?.proposal;
    const nextText = serverProposal || ex.fallbackProposal;
    setErrorState(null);
    setTrace(null);
    setEvidenceOpen(false);
    setProposal(nextText);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextText.length, nextText.length);
      }
    });
  }

  function handleResetToEditor() {
    setTrace(null);
    setEvidenceOpen(false);
    setErrorState(null);
    setProposal('');
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  const verdictStyle = trace ? verdictTokens(trace.assessment.verdict) : null;

  return (
    <div className="mx-auto w-full max-w-[820px] flex flex-col items-center pt-2 sm:pt-8 md:pt-12 pb-6">
      {/* Hero Heading */}
      <header className="pg-animate-hero text-center space-y-3.5 max-w-2xl mb-8 sm:mb-10 px-2">
        <h1 className="font-display text-[40px] sm:text-[54px] lg:text-[62px] font-semibold leading-[1.08] tracking-[-0.03em] text-[var(--pg-text-primary)]">
          Can I do this?
        </h1>
        <p className="text-[16px] sm:text-[17.5px] leading-[1.55] text-[var(--pg-text-secondary)] max-w-[540px] mx-auto">
          Describe what you&apos;re planning and we&apos;ll check it against your company policies.
        </p>
      </header>

      {/* Main Centered Glass Workspace — Transforms smoothly across input, checking, and result */}
      <section className="w-full" aria-live="polite">
        {!loading && !trace && (
          <div className="pg-glass-panel pg-composer-shell pg-animate-result rounded-[24px] p-5 sm:p-7 space-y-4">
            <div className="relative">
              <label htmlFor="proposal-input" className="sr-only">
                Describe what you are planning
              </label>
              <textarea
                ref={textareaRef}
                id="proposal-input"
                rows={4}
                maxLength={4000}
                value={proposal}
                onChange={(e) => {
                  setProposal(e.target.value);
                  if (errorState) setErrorState(null);
                }}
                onKeyDown={handleKeyDown}
                placeholder="Can I book a hotel for a two-night business trip?"
                className="w-full rounded-[16px] bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] px-4 sm:px-5 py-4 pr-11 text-[16px] leading-[1.6] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] resize-none focus:outline-none focus:border-[var(--pg-primary)]/50 transition-colors"
              />

              {proposal.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setProposal('');
                    setErrorState(null);
                    textareaRef.current?.focus();
                  }}
                  aria-label="Clear text"
                  title="Clear text"
                  className="pg-btn absolute top-3.5 right-3.5 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)] hover:bg-[var(--pg-divider)] cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Friendly validation or request error — never disguised as a verdict */}
            {errorState && (
              <div
                role="alert"
                style={{
                  borderColor:
                    errorState.action === 'add_policy'
                      ? 'var(--pg-approval-border)'
                      : 'var(--pg-non-compliant-border)',
                  backgroundColor:
                    errorState.action === 'add_policy'
                      ? 'var(--pg-approval-bg)'
                      : 'var(--pg-non-compliant-bg)',
                }}
                className="rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 text-[14px] text-[var(--pg-text-primary)]">
                  <AlertCircle
                    className="h-4.5 w-4.5 shrink-0 mt-0.5"
                    style={{
                      color:
                        errorState.action === 'add_policy'
                          ? 'var(--pg-approval)'
                          : 'var(--pg-non-compliant)',
                    }}
                    aria-hidden="true"
                  />
                  <span>{errorState.message}</span>
                </div>

                {errorState.action === 'add_policy' && (
                  <button
                    type="button"
                    onClick={() => onNavigate('policy_library')}
                    className="pg-btn inline-flex items-center justify-center rounded-lg bg-[var(--pg-primary)] px-3.5 py-2 text-[13px] font-semibold text-[var(--pg-primary-fg)] hover:bg-[var(--pg-primary-hover)] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Add Policy
                  </button>
                )}

                {errorState.action === 'retry' && hasText && (
                  <button
                    type="button"
                    onClick={() => void submitCheck()}
                    className="pg-btn inline-flex items-center justify-center rounded-lg border border-[var(--pg-border-strong)] bg-[var(--pg-surface-elevated)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--pg-text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            {/* Gentle no-policies notice before submission */}
            {noPolicies && !errorState && (
              <div
                style={{
                  borderColor: 'var(--pg-approval-border)',
                  backgroundColor: 'var(--pg-approval-bg)',
                }}
                className="rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <span className="text-[14px] text-[var(--pg-text-primary)]">
                  No policies added yet. Add a PDF so we can check your question.
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('policy_library')}
                  className="pg-btn inline-flex items-center justify-center rounded-lg bg-[var(--pg-primary)] px-3.5 py-2 text-[13px] font-semibold text-[var(--pg-primary-fg)] hover:bg-[var(--pg-primary-hover)] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Add Policy
                </button>
              </div>
            )}

            {/* Disclosure & Primary Check Action */}
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-4 pt-1">
              <p className="text-[12.5px] leading-[1.5] text-[var(--pg-text-muted)] max-w-[460px]">
                Your text and relevant policy excerpts are sent to Google. A person makes the final decision.
              </p>

              <button
                type="button"
                disabled={loading || !hasText}
                onClick={() => void submitCheck()}
                className="pg-btn group inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--pg-primary)] px-6 py-3 min-h-[46px] text-[15px] font-semibold text-[var(--pg-primary-fg)] hover:bg-[var(--pg-primary-hover)] active:bg-[var(--pg-primary-pressed)] disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
              >
                <span>Check</span>
                <ArrowRight
                  className="h-4 w-4 shrink-0 transition-transform duration-160 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
        )}

        {/* Calm Checking Animation (follows real request state only) */}
        {loading && (
          <div
            role="status"
            className="pg-glass-panel pg-scan-surface pg-animate-result rounded-[24px] px-6 sm:px-10 py-14 sm:py-16 flex flex-col items-center text-center gap-5"
          >
            <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--pg-primary)]/30 bg-[var(--pg-accent-soft)]">
              <FileText
                className="h-7 w-7 text-[var(--pg-primary)]"
                aria-hidden="true"
              />
            </div>

            <div className="space-y-3 w-full max-w-xs">
              <p className="font-display text-[20px] sm:text-[22px] font-medium text-[var(--pg-text-primary)]">
                Reading your policies…
              </p>
              <div className="pg-scan-line w-full" aria-hidden="true" />
            </div>
          </div>
        )}

        {/* Signature Verdict Transformation */}
        {trace && verdictStyle && !loading && (
          <article
            style={{
              backgroundColor: verdictStyle.glass,
              borderColor: verdictStyle.border,
              boxShadow: 'var(--pg-shadow-elevated)',
            }}
            className="pg-animate-result rounded-[24px] border backdrop-blur-[26px] p-6 sm:p-8 space-y-6"
          >
            {/* 1. Verdict & Animated Seal */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-5">
              <VerdictSeal verdict={trace.assessment.verdict} size={68} />
              <div className="space-y-1 min-w-0">
                <h2
                  style={{ color: verdictStyle.fg }}
                  className="font-display text-[28px] sm:text-[36px] font-semibold leading-[1.12] tracking-[-0.02em]"
                >
                  {trace.assessment.verdict}
                </h2>
                <p className="text-[14px] text-[var(--pg-text-secondary)] line-clamp-2">
                  {trace.proposal}
                </p>
              </div>
            </div>

            <div className="border-t border-[var(--pg-divider)] pt-6 space-y-5">
              {/* 2. Why? */}
              <div className="space-y-1.5">
                <h3 className="font-display text-[15px] font-semibold text-[var(--pg-text-primary)]">
                  Why?
                </h3>
                <p className="text-[15.5px] leading-[1.65] text-[var(--pg-text-primary)]">
                  {trace.assessment.reasoning}
                </p>
              </div>

              {/* 3. What should I do next? */}
              <div className="space-y-1.5">
                <h3 className="font-display text-[15px] font-semibold text-[var(--pg-text-primary)]">
                  What should I do next?
                </h3>
                <p className="text-[15.5px] leading-[1.65] font-medium text-[var(--pg-text-primary)]">
                  {trace.assessment.recommended_next_step}
                </p>
              </div>

              {/* Required approver (only when supported by result) */}
              {trace.assessment.required_approver && (
                <div className="flex items-start gap-2.5 rounded-xl bg-[var(--pg-surface-elevated)]/75 border border-[var(--pg-border-subtle)] px-4 py-3 text-[14.5px] text-[var(--pg-text-primary)]">
                  <UserCheck
                    className="h-4.5 w-4.5 shrink-0 mt-0.5 text-[var(--pg-primary)]"
                    aria-hidden="true"
                  />
                  <div>
                    <span className="font-semibold">Approval needed from: </span>
                    <span>{trace.assessment.required_approver}</span>
                  </div>
                </div>
              )}

              {/* Missing details (only when relevant) */}
              {trace.assessment.missing_information.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-display text-[15px] font-semibold text-[var(--pg-text-primary)]">
                    Details to include
                  </h3>
                  <ul className="space-y-1.5 pl-5 list-disc text-[14.5px] leading-[1.55] text-[var(--pg-text-secondary)]">
                    {trace.assessment.missing_information.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* 4. Expandable Policy Evidence (collapsed by default) */}
            <div className="border-t border-[var(--pg-divider)] pt-4 space-y-2">
              <button
                type="button"
                aria-expanded={evidenceOpen}
                aria-controls="policy-evidence-panel"
                onClick={() => setEvidenceOpen((open) => !open)}
                className="pg-btn inline-flex items-center gap-2 rounded-xl px-3 py-2 -ml-3 text-[14.5px] font-semibold text-[var(--pg-text-primary)] hover:bg-[var(--pg-divider)]/60 cursor-pointer"
              >
                <Bookmark className="h-4 w-4 text-[var(--pg-primary)]" aria-hidden="true" />
                <span>View policy evidence</span>
                <ChevronDown
                  className={`h-4 w-4 text-[var(--pg-text-muted)] transition-transform duration-240 ${
                    evidenceOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              <div
                id="policy-evidence-panel"
                className="pg-accordion"
                data-open={evidenceOpen ? 'true' : 'false'}
              >
                <div className="pg-accordion-inner">
                  <div className="pt-2 pb-1 space-y-3">
                    {trace.assessment.citations.length === 0 ? (
                      <p className="rounded-xl bg-[var(--pg-surface-elevated)]/75 border border-[var(--pg-border-subtle)] px-4 py-3.5 text-[14px] text-[var(--pg-text-secondary)]">
                        No matching policy passage was found for this request. Please check with your manager or policy owner before going ahead.
                      </p>
                    ) : (
                      trace.assessment.citations.map((cit, idx) => {
                        const snap = trace.selectedEvidence.find(
                          (e) => e.chunk_id === cit.chunk_id
                        );
                        return (
                          <figure
                            key={`${cit.chunk_id}-${idx}`}
                            className="rounded-xl bg-[var(--pg-surface-elevated)]/90 border border-[var(--pg-border-subtle)] p-4 sm:p-5 space-y-2.5"
                          >
                            <figcaption className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px]">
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
                            </figcaption>

                            <blockquote
                              style={{ borderColor: 'var(--pg-primary)' }}
                              className="border-l-2 pl-4 text-[14.5px] leading-[1.65]"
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

            {/* 5. Check another proposal */}
            <div className="border-t border-[var(--pg-divider)] pt-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <p className="text-[12.5px] text-[var(--pg-text-muted)]">
                A person makes the final decision.
              </p>

              <button
                type="button"
                onClick={handleResetToEditor}
                className="pg-btn inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--pg-primary)] px-5 py-2.5 min-h-[44px] text-[14.5px] font-semibold text-[var(--pg-primary-fg)] hover:bg-[var(--pg-primary-hover)] active:bg-[var(--pg-primary-pressed)] cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Check another proposal</span>
              </button>
            </div>
          </article>
        )}
      </section>

      {/* Three Interactive Example Cards */}
      {!loading && !trace && (
        <section className="w-full mt-9 sm:mt-11 space-y-3.5" aria-label="Example questions">
          <p className="text-center text-[13.5px] font-medium text-[var(--pg-text-secondary)]">
            Try an example
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {THREE_EXAMPLES.map((ex, idx) => {
              const Icon = ex.Icon;
              const staggerClass =
                idx === 0 ? 'pg-stagger-1' : idx === 1 ? 'pg-stagger-2' : 'pg-stagger-3';

              return (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => handleExampleClick(ex)}
                  className={`pg-glass pg-card-interactive ${staggerClass} group rounded-2xl p-4 sm:p-5 text-left flex flex-col justify-between gap-3 cursor-pointer min-h-[112px]`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--pg-accent-soft)] text-[var(--pg-primary)] transition-transform duration-160 group-hover:scale-105">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <ArrowUpRight
                      className="h-4 w-4 text-[var(--pg-text-muted)] transition-transform duration-160 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--pg-primary)]"
                      aria-hidden="true"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="font-display text-[13px] font-semibold text-[var(--pg-text-secondary)]">
                      {ex.label}
                    </div>
                    <div className="text-[14px] leading-[1.45] font-medium text-[var(--pg-text-primary)]">
                      &ldquo;{ex.prompt}&rdquo;
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
