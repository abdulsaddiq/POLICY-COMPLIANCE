import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Briefcase,
  Building2,
  ChevronDown,
  Eye,
  FileText,
  GraduationCap,
  Home,
  Plane,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  UserCheck,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { HighlightedQuoteText, VerdictSeal, verdictTokens } from '../components/VerdictBadge';
import { friendlyCheckError } from '../lib/friendlyError';
import type { OverviewResponse, PageId, PipelineTrace } from '../types';

type ScenarioGroup = 'corporate' | 'jobs' | 'colleges';

interface ExampleScenario {
  id: string;
  group: ScenarioGroup;
  label: string;
  prompt: string;
  fullProposal: string;
  exampleIndex?: number;
  Icon: typeof Plane;
}

const SCENARIO_GROUPS: Array<{
  id: ScenarioGroup;
  label: string;
  Icon: typeof Building2;
}> = [
  { id: 'corporate', label: 'Corporate', Icon: Building2 },
  { id: 'jobs', label: 'Jobs & HR', Icon: Briefcase },
  { id: 'colleges', label: 'Colleges', Icon: GraduationCap },
];

const EXAMPLES_BY_GROUP: Record<ScenarioGroup, ExampleScenario[]> = {
  corporate: [
    {
      id: 'travel',
      group: 'corporate',
      label: 'Business travel',
      prompt: 'Can I book a hotel for $205 a night?',
      fullProposal:
        'Booking a 2-night domestic trip through the corporate travel portal with a 2.5-hour Economy flight and a hotel in Chicago at $205 USD per night pre-tax. Total estimated trip cost is $1,180 USD and my budget center has funds available.',
      exampleIndex: 0,
      Icon: Plane,
    },
    {
      id: 'security',
      group: 'corporate',
      label: 'Data security',
      prompt: 'Can I copy company files to my personal USB?',
      fullProposal:
        'I plan to copy our unreleased financial forecast spreadsheet onto my personal unencrypted USB flash drive and also paste customer PII rows into a free public consumer AI chatbot to clean formatting.',
      exampleIndex: 1,
      Icon: ShieldAlert,
    },
    {
      id: 'expenses',
      group: 'corporate',
      label: 'Client expenses',
      prompt: 'Can I spend $160 per guest on a client dinner?',
      fullProposal:
        'For a 3-night client summit in London (High-Cost Tier), I want to book a hotel at $395 USD per night pre-tax and host 3 external clients for dinner totaling $480 USD ($160 USD per attendee). I have not yet submitted pre-approval.',
      exampleIndex: 2,
      Icon: Utensils,
    },
  ],
  jobs: [
    {
      id: 'intern',
      group: 'jobs',
      label: 'Internship stipend',
      prompt: 'Can we hire an unpaid undergraduate intern?',
      fullProposal:
        'My marketing team wants to bring on an undergraduate student for a 10-week unpaid summer internship working 35 hours per week on campaign design using their personal laptop.',
      Icon: Briefcase,
    },
    {
      id: 'moonlight',
      group: 'jobs',
      label: 'Side consulting',
      prompt: 'Can I freelance on weekends for a client?',
      fullProposal:
        'I am a full-time engineer and want to take a paid 6-hour-per-week freelance web design contract on weekends for a local bakery (not a competitor or vendor), using my own laptop outside work hours. I have not notified my manager or Legal yet.',
      Icon: Sparkles,
    },
    {
      id: 'referral',
      group: 'jobs',
      label: 'Employee referral',
      prompt: 'Can I refer my cousin for a role on my team?',
      fullProposal:
        'I want to submit my spouse through the ATS portal for an open analyst position that reports directly to me, and also sit on the final interview panel to help decide.',
      Icon: Users,
    },
  ],
  colleges: [
    {
      id: 'attendance',
      group: 'colleges',
      label: 'Medical condonation',
      prompt: 'My attendance is 68% due to hospital stay.',
      fullProposal:
        'My attendance in Algorithms is 68% this semester because I was hospitalized for 8 days. I have a registered physician certificate and want to apply for medical condonation within 3 days of returning to campus.',
      Icon: GraduationCap,
    },
    {
      id: 'exams',
      group: 'colleges',
      label: 'Exams & AI use',
      prompt: 'Can I wear my smartwatch in the final exam?',
      fullProposal:
        'Can I bring my smartwatch into the final university examination hall just to check the time, and submit an essay generated mostly by an AI chatbot without mentioning it in an acknowledgment note?',
      Icon: ShieldAlert,
    },
    {
      id: 'hostel',
      group: 'colleges',
      label: 'Hostel & curfew',
      prompt: 'Can I stay out overnight this Saturday?',
      fullProposal:
        'I am a first-year undergraduate student living in the campus hostel and want to stay overnight off-campus this Saturday at a friend’s place. I have submitted the online Night-Out Pass 36 hours in advance with guardian confirmation.',
      Icon: Home,
    },
  ],
};

export function ComplianceCheckPage({
  overview,
  userFirstName,
  prefillProposal,
  onPrefillConsumed,
  onNavigate,
  onOpenPolicyByName,
  onAssessmentSaved,
  onToast,
}: {
  overview: OverviewResponse | null;
  userFirstName?: string;
  prefillProposal?: string;
  onPrefillConsumed?: () => void;
  onNavigate: (page: PageId) => void;
  onOpenPolicyByName: (documentName: string, page: number) => void;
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
  const [scenarioGroup, setScenarioGroup] = useState<ScenarioGroup>('corporate');

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const inFlightRef = useRef(false);

  const hasText = proposal.trim().length > 0;
  const charPct = Math.min(100, Math.round((proposal.length / 4000) * 100));
  const noPolicies = overview !== null && overview.policyCount === 0 && !overview.isSeeding;

  // Handle "Ask about this policy" prefill from PDF viewer
  useEffect(() => {
    if (!prefillProposal) return;
    setTrace(null);
    setEvidenceOpen(false);
    setErrorState(null);
    setProposal(prefillProposal);
    onPrefillConsumed?.();
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(prefillProposal.length, prefillProposal.length);
      }
    });
  }, [prefillProposal, onPrefillConsumed]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el || loading || trace) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(Math.max(el.scrollHeight, 132), 280);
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
    const serverProposal =
      ex.exampleIndex !== undefined ? overview?.examples?.[ex.exampleIndex]?.proposal : undefined;
    const nextText = serverProposal || ex.fullProposal;
    setErrorState(null);
    setTrace(null);
    setEvidenceOpen(false);
    setProposal(nextText);
    onToast('info', `Loaded "${ex.label}" scenario`);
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
  const activeExamples = EXAMPLES_BY_GROUP[scenarioGroup];

  return (
    <div className="mx-auto w-full max-w-[840px] flex flex-col items-center pt-2 sm:pt-7 md:pt-10 pb-6">
      {/* Editorial Hero Heading */}
      <header className="pg-animate-hero text-center space-y-3.5 max-w-2xl mb-8 sm:mb-9 px-2">
        <h1 className="font-display text-[42px] sm:text-[56px] lg:text-[64px] font-semibold leading-[1.06] tracking-[-0.03em] text-[var(--pg-text-primary)]">
          Can I do this?
        </h1>
        <p className="text-[16px] sm:text-[17.5px] leading-[1.55] text-[var(--pg-text-secondary)] max-w-[540px] mx-auto">
          {userFirstName ? `Hi ${userFirstName} — describe` : 'Describe'} a work plan, job question, or college rule, and we&apos;ll check the exact policy page for you.
        </p>
      </header>

      {/* Main Workspace */}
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
                placeholder="Ask anything — e.g. Can I book a $205 hotel? Can I apply for medical condonation at 68%? Can I freelance on weekends?"
                className="w-full rounded-[16px] bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] px-4 sm:px-5 py-4 pr-11 text-[16px] leading-[1.6] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] resize-none focus:outline-none focus:border-[var(--pg-accent)]/60 transition-colors"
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
                  className="pg-btn absolute top-3.5 right-3.5 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)] hover:bg-[var(--pg-bg-secondary)] cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}

              {/* Subtle ink character progress indicator */}
              {proposal.length > 0 && (
                <div className="mt-2 flex items-center gap-3 px-1">
                  <div className="h-1 flex-1 rounded-full bg-[var(--pg-border-subtle)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-200"
                      style={{
                        width: `${Math.max(2, charPct)}%`,
                        background: 'linear-gradient(90deg, var(--pg-accent), var(--pg-primary))',
                      }}
                    />
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-[var(--pg-text-muted)]">
                    {proposal.length}/4000
                  </span>
                </div>
              )}
            </div>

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
                    className="pg-btn pg-btn-primary inline-flex items-center justify-center rounded-lg px-3.5 py-2 text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Add Policy
                  </button>
                )}

                {errorState.action === 'retry' && hasText && (
                  <button
                    type="button"
                    onClick={() => void submitCheck()}
                    className="pg-btn inline-flex items-center justify-center rounded-lg border border-[var(--pg-border-strong)] bg-[var(--pg-surface-elevated)] px-3.5 py-1.5 text-[13px] font-semibold text-[var(--pg-text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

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
                  className="pg-btn pg-btn-primary inline-flex items-center justify-center rounded-lg px-3.5 py-2 text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Add Policy
                </button>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-4 pt-1">
              <p className="text-[12.5px] leading-[1.5] text-[var(--pg-text-muted)] max-w-[460px]">
                Your text and relevant policy excerpts are checked to give an answer. A person makes the final decision.
              </p>

              <button
                type="button"
                disabled={loading || !hasText}
                onClick={() => void submitCheck()}
                className={`pg-btn pg-tap-ring group inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 min-h-[46px] text-[15px] font-semibold whitespace-nowrap shrink-0 ${
                  hasText
                    ? 'pg-btn-accent cursor-pointer'
                    : 'bg-[var(--pg-bg-secondary)] text-[var(--pg-text-muted)] border border-[var(--pg-border-strong)] cursor-not-allowed'
                }`}
              >
                <span>Check policy</span>
                <ArrowRight
                  className="h-4 w-4 shrink-0 transition-transform duration-180 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
        )}

        {/* Warm Checking Animation */}
        {loading && (
          <div
            role="status"
            className="pg-glass-panel pg-scan-surface pg-animate-result rounded-[24px] px-6 sm:px-10 py-14 sm:py-16 flex flex-col items-center text-center gap-5"
          >
            <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--pg-accent)]/35 bg-[var(--pg-accent-soft)]">
              <FileText className="h-7 w-7 text-[var(--pg-accent)]" aria-hidden="true" />
            </div>

            <div className="space-y-3 w-full max-w-xs">
              <p className="font-display text-[21px] sm:text-[23px] font-semibold text-[var(--pg-text-primary)]">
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
            className="pg-animate-result rounded-[24px] border p-6 sm:p-8 space-y-6"
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-5">
              <VerdictSeal verdict={trace.assessment.verdict} size={70} />
              <div className="space-y-1 min-w-0">
                <h2
                  style={{ color: verdictStyle.fg }}
                  className="font-display text-[30px] sm:text-[38px] font-semibold leading-[1.1] tracking-[-0.02em]"
                >
                  {trace.assessment.verdict}
                </h2>
                <p className="text-[14px] text-[var(--pg-text-secondary)] line-clamp-2">
                  {trace.proposal}
                </p>
              </div>
            </div>

            <div className="border-t border-[var(--pg-divider)] pt-6 space-y-5">
              <div className="space-y-1.5">
                <h3 className="font-display text-[15.5px] font-semibold text-[var(--pg-text-primary)]">
                  Why?
                </h3>
                <p className="text-[15.5px] leading-[1.68] text-[var(--pg-text-primary)]">
                  {trace.assessment.reasoning}
                </p>
              </div>

              <div className="space-y-1.5">
                <h3 className="font-display text-[15.5px] font-semibold text-[var(--pg-text-primary)]">
                  What should I do next?
                </h3>
                <p className="text-[15.5px] leading-[1.68] font-semibold text-[var(--pg-text-primary)]">
                  {trace.assessment.recommended_next_step}
                </p>
              </div>

              {trace.assessment.required_approver && (
                <div className="flex items-start gap-2.5 rounded-xl bg-[var(--pg-surface-elevated)] border border-[var(--pg-border-subtle)] px-4 py-3 text-[14.5px] text-[var(--pg-text-primary)]">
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

              {trace.assessment.missing_information.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-display text-[15.5px] font-semibold text-[var(--pg-text-primary)]">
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

            {/* Expandable Policy Evidence with Direct PDF View Link */}
            <div className="border-t border-[var(--pg-divider)] pt-4 space-y-2">
              <button
                type="button"
                aria-expanded={evidenceOpen}
                aria-controls="policy-evidence-panel"
                onClick={() => setEvidenceOpen((open) => !open)}
                className="pg-btn inline-flex items-center gap-2 rounded-xl px-3 py-2 -ml-3 text-[14.5px] font-semibold text-[var(--pg-text-primary)] hover:bg-[var(--pg-surface-elevated)]/60 cursor-pointer"
              >
                <Bookmark className="h-4 w-4 text-[var(--pg-accent)]" aria-hidden="true" />
                <span>View supporting policy quotes</span>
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
                      <p className="rounded-xl bg-[var(--pg-surface-elevated)] border border-[var(--pg-border-subtle)] px-4 py-3.5 text-[14px] text-[var(--pg-text-secondary)]">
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
                            className="rounded-xl bg-[var(--pg-surface-elevated)] border border-[var(--pg-border-subtle)] p-4 sm:p-5 space-y-2.5"
                          >
                            <figcaption className="flex flex-wrap items-center justify-between gap-2 text-[13.5px]">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span className="font-semibold text-[var(--pg-text-primary)]">
                                  {cit.document}
                                </span>
                                <span aria-hidden="true" className="text-[var(--pg-text-muted)]">·</span>
                                <span className="text-[var(--pg-text-secondary)]">Page {cit.page}</span>
                                {cit.clause && (
                                  <>
                                    <span aria-hidden="true" className="text-[var(--pg-text-muted)]">·</span>
                                    <span className="text-[var(--pg-text-secondary)]">{cit.clause}</span>
                                  </>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => onOpenPolicyByName(cit.document, cit.page)}
                                className="pg-chip inline-flex items-center gap-1 rounded-lg bg-[var(--pg-accent-soft)] px-2.5 py-1 text-[12px] font-semibold text-[var(--pg-accent-dark)] hover:bg-[var(--pg-accent)] hover:text-[var(--pg-accent-fg)] cursor-pointer shrink-0"
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Open PDF</span>
                              </button>
                            </figcaption>

                            <blockquote
                              style={{ borderColor: 'var(--pg-accent)' }}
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

            <div className="border-t border-[var(--pg-divider)] pt-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <p className="text-[12.5px] text-[var(--pg-text-muted)]">
                A person makes the final decision.
              </p>

              <button
                type="button"
                onClick={handleResetToEditor}
                className="pg-btn pg-btn-primary pg-tap-ring inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 min-h-[44px] text-[14.5px] font-semibold cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Check another proposal</span>
              </button>
            </div>
          </article>
        )}
      </section>

      {/* Interactive Scenario Picker across Corporate / Jobs & HR / Colleges */}
      {!loading && !trace && (
        <section className="w-full mt-9 sm:mt-11 space-y-4" aria-label="Example questions">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-[14px] font-semibold text-[var(--pg-text-secondary)]">
              Try a scenario
            </p>

            <div
              role="tablist"
              aria-label="Example scenario categories"
              className="inline-flex items-center gap-1 rounded-xl p-1 bg-[var(--pg-bg-secondary)] border border-[var(--pg-border-subtle)] self-start sm:self-auto"
            >
              {SCENARIO_GROUPS.map(({ id, label, Icon }) => {
                const active = scenarioGroup === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setScenarioGroup(id)}
                    className={`pg-chip pg-tap-ring inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-semibold cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[var(--pg-surface-elevated)] text-[var(--pg-text-primary)] shadow-xs border border-[var(--pg-border-strong)]'
                        : 'text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)]'
                    }`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 ${
                        active ? 'text-[var(--pg-accent)]' : 'text-[var(--pg-text-muted)]'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div key={scenarioGroup} className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {activeExamples.map((ex, idx) => {
              const Icon = ex.Icon;
              const staggerClass =
                idx === 0 ? 'pg-stagger-1' : idx === 1 ? 'pg-stagger-2' : 'pg-stagger-3';

              return (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => handleExampleClick(ex)}
                  className={`pg-glass pg-card-interactive pg-tap-ring ${staggerClass} group rounded-2xl p-4 sm:p-5 text-left flex flex-col justify-between gap-3 cursor-pointer min-h-[120px]`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--pg-accent-soft)] text-[var(--pg-accent)] transition-transform duration-240 group-hover:scale-110 group-hover:-rotate-3">
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <ArrowUpRight
                      className="h-4 w-4 text-[var(--pg-text-muted)] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--pg-accent)]"
                      aria-hidden="true"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="text-[12.5px] font-semibold text-[var(--pg-text-secondary)]">
                      {ex.label}
                    </div>
                    <div className="font-display text-[15px] leading-[1.4] font-semibold text-[var(--pg-text-primary)]">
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
