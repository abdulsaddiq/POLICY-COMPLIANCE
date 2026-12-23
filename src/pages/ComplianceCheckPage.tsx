import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Bookmark,
  Briefcase,
  Building2,
  ChevronDown,
  Clock,
  Eye,
  FileText,
  GraduationCap,
  Home,
  LayoutGrid,
  Lightbulb,
  Loader2,
  MessageSquare,
  Paperclip,
  Plane,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  UserCheck,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { HighlightedQuoteText, VerdictSeal, verdictTokens } from '../components/VerdictBadge';
import { friendlyCheckError, friendlyUploadError } from '../lib/friendlyError';
import scenarioTravelImg from '../assets/images/scenario_travel_1798053848339.jpg';
import scenarioSecurityImg from '../assets/images/scenario_security_1798053848315.jpg';
import scenarioExpensesImg from '../assets/images/scenario_expenses_1798053848202.jpg';
import scenarioJobsImg from '../assets/images/scenario_jobs_1798053847937.jpg';
import scenarioCollegeImg from '../assets/images/scenario_college_1798053849427.jpg';
import type { AssessmentRecord, OverviewResponse, PageId, PipelineTrace } from '../types';

type ScenarioGroup = 'all' | 'corporate' | 'jobs' | 'colleges';

interface ExampleScenario {
  id: string;
  group: Exclude<ScenarioGroup, 'all'>;
  label: string;
  prompt: string;
  fullProposal: string;
  exampleIndex?: number;
  image: string;
  Icon: typeof Plane;
}

const SCENARIO_GROUPS: Array<{
  id: ScenarioGroup;
  label: string;
  Icon?: typeof Building2;
}> = [
  { id: 'all', label: 'All' },
  { id: 'corporate', label: 'Corporate', Icon: Building2 },
  { id: 'jobs', label: 'Jobs & HR', Icon: Briefcase },
  { id: 'colleges', label: 'Colleges', Icon: GraduationCap },
];

const QUICK_SUGGESTIONS: Array<{ label: string; full: string }> = [
  {
    label: 'Can I take a week leave?',
    full: 'I want to take 5 consecutive days of paid annual leave next month with 2 weeks notice. Is that within policy?',
  },
  {
    label: 'Is remote work allowed?',
    full: 'Can I work remotely from another city for 3 days a week for the next month without special executive approval?',
  },
  {
    label: 'Can I spend $205 on a hotel?',
    full: 'Booking a 2-night domestic trip through the corporate travel portal with a 2.5-hour Economy flight and a hotel in Chicago at $205 USD per night pre-tax.',
  },
];

const ALL_SCENARIOS: ExampleScenario[] = [
  {
    id: 'travel',
    group: 'corporate',
    label: 'Business travel',
    prompt: 'Can I book a hotel for $205 a night?',
    fullProposal:
      'Booking a 2-night domestic trip through the corporate travel portal with a 2.5-hour Economy flight and a hotel in Chicago at $205 USD per night pre-tax. Total estimated trip cost is $1,180 USD and my budget center has funds available.',
    exampleIndex: 0,
    image: scenarioTravelImg,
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
    image: scenarioSecurityImg,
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
    image: scenarioExpensesImg,
    Icon: Utensils,
  },
  {
    id: 'intern',
    group: 'jobs',
    label: 'Internship stipend',
    prompt: 'Can we hire an unpaid undergraduate intern?',
    fullProposal:
      'My marketing team wants to bring on an undergraduate student for a 10-week unpaid summer internship working 35 hours per week on campaign design using their personal laptop.',
    image: scenarioJobsImg,
    Icon: Briefcase,
  },
  {
    id: 'moonlight',
    group: 'jobs',
    label: 'Side consulting',
    prompt: 'Can I freelance on weekends for a client?',
    fullProposal:
      'I am a full-time engineer and want to take a paid 6-hour-per-week freelance web design contract on weekends for a local bakery (not a competitor or vendor), using my own laptop outside work hours. I have not notified my manager or Legal yet.',
    image: scenarioSecurityImg,
    Icon: Sparkles,
  },
  {
    id: 'referral',
    group: 'jobs',
    label: 'Employee referral',
    prompt: 'Can I refer my spouse for a role on my team?',
    fullProposal:
      'I want to submit my spouse through the ATS portal for an open analyst position that reports directly to me, and also sit on the final interview panel to help decide.',
    image: scenarioExpensesImg,
    Icon: Users,
  },
  {
    id: 'attendance',
    group: 'colleges',
    label: 'Medical condonation',
    prompt: 'My attendance is 68% due to hospital stay.',
    fullProposal:
      'My attendance in Algorithms is 68% this semester because I was hospitalized for 8 days. I have a registered physician certificate and want to apply for medical condonation within 3 days of returning to campus.',
    image: scenarioCollegeImg,
    Icon: GraduationCap,
  },
  {
    id: 'exams',
    group: 'colleges',
    label: 'Exams & AI use',
    prompt: 'Can I wear my smartwatch in the final exam?',
    fullProposal:
      'Can I bring my smartwatch into the final university examination hall just to check the time, and submit an essay generated mostly by an AI chatbot without mentioning it in an acknowledgment note?',
    image: scenarioSecurityImg,
    Icon: ShieldAlert,
  },
  {
    id: 'hostel',
    group: 'colleges',
    label: 'Hostel & curfew',
    prompt: 'Can I stay out overnight this Saturday?',
    fullProposal:
      'I am a first-year undergraduate student living in the campus hostel and want to stay overnight off-campus this Saturday at a friend’s place. I have submitted the online Night-Out Pass 36 hours in advance with guardian confirmation.',
    image: scenarioCollegeImg,
    Icon: Home,
  },
];

function buildSparklinePath(assessments: AssessmentRecord[]): string {
  // Compute real daily check counts across the past 7 days
  const now = new Date();
  const buckets = [0, 0, 0, 0, 0, 0, 0];
  for (const a of assessments) {
    const t = Date.parse(a.createdAt);
    if (Number.isNaN(t)) continue;
    const diffDays = Math.floor((now.getTime() - t) / (24 * 60 * 60 * 1000));
    if (diffDays >= 0 && diffDays < 7) {
      buckets[6 - diffDays] += 1;
    }
  }
  const max = Math.max(...buckets, 1);
  const w = 220;
  const h = 44;
  const stepX = w / (buckets.length - 1);
  const points = buckets.map((val, idx) => ({
    x: idx * stepX,
    y: h - 6 - (val / max) * (h - 14),
  }));

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const cx = ((prev.x + curr.x) / 2).toFixed(1);
    d += ` C ${cx} ${prev.y.toFixed(1)}, ${cx} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }
  return d;
}

export function ComplianceCheckPage({
  overview,
  recentAssessments,
  userFirstName,
  prefillProposal,
  onPrefillConsumed,
  onNavigate,
  onOpenPolicyByName,
  onPoliciesChanged,
  onAssessmentSaved,
  onToast,
}: {
  overview: OverviewResponse | null;
  recentAssessments: AssessmentRecord[];
  userFirstName?: string;
  prefillProposal?: string;
  onPrefillConsumed?: () => void;
  onNavigate: (page: PageId) => void;
  onOpenPolicyByName: (documentName: string, page: number) => void;
  onPoliciesChanged?: () => void;
  onAssessmentSaved: (trace: PipelineTrace) => void;
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [proposal, setProposal] = useState('');
  const [loading, setLoading] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [errorState, setErrorState] = useState<{
    message: string;
    action?: 'add_policy' | 'retry';
  } | null>(null);
  const [trace, setTrace] = useState<PipelineTrace | null>(null);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [scenarioGroup, setScenarioGroup] = useState<ScenarioGroup>('all');

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inFlightRef = useRef(false);

  const hasText = proposal.trim().length > 0;
  const noPolicies = overview !== null && overview.policyCount === 0 && !overview.isSeeding;

  // Real statistics computed directly from live API data (no fabricated numbers)
  const stats = useMemo(() => {
    const policyCount = overview?.policyCount ?? 0;
    const totalChecks = Math.max(overview?.assessmentCount ?? 0, recentAssessments.length);
    const compliantCount = recentAssessments.filter((a) => a.verdict === 'Compliant').length;
    const approvalCount = recentAssessments.filter((a) => a.verdict === 'Requires Approval').length;
    const nonCompliantCount = recentAssessments.filter((a) => a.verdict === 'Non-Compliant').length;
    const complianceRate =
      recentAssessments.length > 0
        ? Math.round((compliantCount / recentAssessments.length) * 100)
        : null;
    const checksLast7Days = recentAssessments.filter((a) => {
      const t = Date.parse(a.createdAt);
      return !Number.isNaN(t) && Date.now() - t <= 7 * 24 * 60 * 60 * 1000;
    }).length;
    const sparkline = buildSparklinePath(recentAssessments);
    return {
      policyCount,
      totalChecks,
      compliantCount,
      approvalCount,
      nonCompliantCount,
      complianceRate,
      checksLast7Days,
      sparkline,
    };
  }, [overview, recentAssessments]);

  const activeScenarios = useMemo(() => {
    if (scenarioGroup === 'all') {
      return ALL_SCENARIOS.slice(0, 3);
    }
    return ALL_SCENARIOS.filter((s) => s.group === scenarioGroup);
  }, [scenarioGroup]);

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
    const nextHeight = Math.min(Math.max(el.scrollHeight, 108), 240);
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

  async function handleAttachPdf(fileList: FileList | null) {
    if (!fileList || fileList.length === 0 || attaching) return;
    const files = Array.from(fileList);
    const nonPdf = files.some(
      (f) => !f.name.toLowerCase().endsWith('.pdf') && f.type !== 'application/pdf'
    );
    if (nonPdf) {
      onToast('error', 'Please attach a PDF file ending in .pdf.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setAttaching(true);
    try {
      const res = await api.uploadPolicies(files);
      const added = res.outcomes.filter((o) => o.status === 'indexed' || o.status === 'partial');
      const duplicate = res.outcomes.some((o) => o.status === 'skipped_duplicate');
      if (added.length > 0) {
        onPoliciesChanged?.();
        onToast(
          'success',
          added.length === 1
            ? `Added "${added[0].document?.title || added[0].filename}" to your policies.`
            : `Added ${added.length} policy PDFs.`
        );
      } else if (duplicate) {
        onToast('info', 'This policy PDF is already in your library.');
      } else {
        const failed = res.outcomes.find((o) => o.status === 'failed');
        onToast('error', friendlyUploadError(failed?.error || failed?.message || 'Unable to upload PDF.'));
      }
    } catch (err) {
      onToast('error', friendlyUploadError(err));
    } finally {
      setAttaching(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !loading) {
      e.preventDefault();
      void submitCheck();
    }
  }

  function fillComposer(text: string, toastMsg?: string) {
    if (loading) return;
    setErrorState(null);
    setTrace(null);
    setEvidenceOpen(false);
    setProposal(text);
    if (toastMsg) onToast('info', toastMsg);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(text.length, text.length);
      }
    });
  }

  function handleExampleClick(ex: ExampleScenario) {
    const serverProposal =
      ex.exampleIndex !== undefined ? overview?.examples?.[ex.exampleIndex]?.proposal : undefined;
    fillComposer(serverProposal || ex.fullProposal, `Loaded "${ex.label}" scenario`);
  }

  function handleResetToEditor() {
    setTrace(null);
    setEvidenceOpen(false);
    setErrorState(null);
    setProposal('');
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  const verdictStyle = trace ? verdictTokens(trace.assessment.verdict) : null;

  // Ring geometry for real Compliance Rate donut
  const ringRadius = 42;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset =
    stats.complianceRate !== null
      ? ringCirc * (1 - Math.max(0, Math.min(100, stats.complianceRate)) / 100)
      : ringCirc;

  return (
    <div className="space-y-8 pb-4">
      {/* Hidden PDF upload input linked to paperclip button */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        className="sr-only"
        onChange={(e) => void handleAttachPdf(e.target.files)}
      />

      {/* TOP SPLIT: Hero + Composer (left) & Quick Stats (right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Left Main Area */}
        <section className="xl:col-span-8 flex flex-col justify-between gap-5 min-w-0">
          {/* Heading Block */}
          <header className="pg-animate-hero space-y-3 pt-1">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--pg-border)] bg-[rgba(210,215,225,0.10)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--pg-text-secondary)]">
              <Sparkles className="h-3.5 w-3.5 text-[var(--pg-primary)]" aria-hidden="true" />
              <span>AI Policy Compliance Assistant</span>
            </div>

            <div className="space-y-2">
              <h1 className="font-display text-[38px] sm:text-[48px] lg:text-[54px] font-semibold leading-[1.05] tracking-[-0.03em] text-[var(--pg-text-primary)]">
                Can I do this?
              </h1>
              <p className="text-[15.5px] sm:text-[16.5px] leading-[1.55] text-[var(--pg-text-secondary)] max-w-[560px]">
                {userFirstName ? `${userFirstName}, ask` : 'Ask'} anything — e.g. &ldquo;Can I book a $205 hotel?&rdquo; or &ldquo;Can I apply for medical condonation at 68%?&rdquo;
              </p>
            </div>
          </header>

          {/* Frosted-Glass Composer / Loading / Verdict */}
          <div aria-live="polite" className="w-full">
            {!loading && !trace && (
              <div className="pg-glass-panel pg-composer-shell pg-animate-result rounded-[20px] p-4 sm:p-5 space-y-4">
                <div className="flex items-center gap-2 text-[13.5px] font-medium text-[var(--pg-text-secondary)] px-1">
                  <MessageSquare className="h-4 w-4 text-[var(--pg-silver-soft)]" aria-hidden="true" />
                  <label htmlFor="proposal-input">Ask a policy question…</label>
                </div>

                <div className="flex items-stretch gap-2.5 sm:gap-3">
                  <div className="relative flex-1 min-w-0">
                    <textarea
                      ref={textareaRef}
                      id="proposal-input"
                      rows={3}
                      maxLength={4000}
                      value={proposal}
                      onChange={(e) => {
                        setProposal(e.target.value);
                        if (errorState) setErrorState(null);
                      }}
                      onKeyDown={handleKeyDown}
                      placeholder="Can I book a $205 hotel? Can I apply for medical condonation at 68%? Can I freelance on weekends?"
                      className="w-full h-full rounded-[14px] bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] px-4 py-3.5 pr-10 text-[15px] leading-[1.55] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] resize-none focus:outline-none focus:border-[var(--pg-primary)]/60 transition-colors"
                    />
                    {proposal.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setProposal('');
                          setErrorState(null);
                          textareaRef.current?.focus();
                        }}
                        aria-label="Clear question"
                        className="absolute top-3 right-3 inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)] hover:bg-[rgba(210,215,225,0.12)] cursor-pointer transition-colors"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  {/* Attachment Button (uploads PDF directly to Policy Library) */}
                  <button
                    type="button"
                    disabled={attaching}
                    onClick={() => fileInputRef.current?.click()}
                    title="Attach a policy PDF"
                    aria-label="Attach a policy PDF"
                    className="pg-btn pg-btn-glass flex flex-col items-center justify-center w-12 sm:w-13 rounded-[14px] shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    {attaching ? (
                      <Loader2 className="h-4.5 w-4.5 animate-spin text-[var(--pg-primary)]" aria-hidden="true" />
                    ) : (
                      <Paperclip className="h-4.5 w-4.5 text-[var(--pg-text-primary)]" aria-hidden="true" />
                    )}
                  </button>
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
                    className="rounded-[12px] border px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                  >
                    <div className="flex items-start gap-2 text-[13.5px] text-[var(--pg-text-primary)]">
                      <AlertCircle
                        className="h-4 w-4 shrink-0 mt-0.5"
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
                        className="pg-btn pg-btn-primary rounded-lg px-3 py-1.5 text-[12.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Add Policy
                      </button>
                    )}
                    {errorState.action === 'retry' && hasText && (
                      <button
                        type="button"
                        onClick={() => void submitCheck()}
                        className="pg-btn pg-btn-glass rounded-lg px-3 py-1.5 text-[12.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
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
                    className="rounded-[12px] border px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                  >
                    <span className="text-[13.5px] text-[var(--pg-text-primary)]">
                      No policies added yet. Attach or upload a PDF to check your question.
                    </span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="pg-btn pg-btn-primary rounded-lg px-3 py-1.5 text-[12.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Attach PDF
                    </button>
                  </div>
                )}

                {/* Bottom Action Row: Suggested questions + Check policy button */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--pg-text-secondary)] mr-1">
                      <Lightbulb className="h-3.5 w-3.5 text-[var(--pg-primary)]" aria-hidden="true" />
                      <span>Try asking:</span>
                    </span>
                    {QUICK_SUGGESTIONS.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => fillComposer(item.full)}
                        className="pg-chip rounded-full border border-[var(--pg-border-subtle)] bg-[rgba(210,215,225,0.08)] hover:bg-[rgba(210,215,225,0.16)] hover:border-[var(--pg-border-strong)] px-3 py-1.5 text-[12px] font-medium text-[var(--pg-text-primary)] whitespace-nowrap cursor-pointer"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={loading || !hasText}
                    onClick={() => void submitCheck()}
                    className={`pg-btn group inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 min-h-[42px] text-[14px] font-semibold whitespace-nowrap shrink-0 ${
                      hasText
                        ? 'pg-btn-accent cursor-pointer'
                        : 'bg-[rgba(210,215,225,0.14)] text-[var(--pg-text-muted)] border border-[var(--pg-border-subtle)] cursor-not-allowed'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Check policy</span>
                    <ArrowRight
                      className="h-3.5 w-3.5 shrink-0 transition-transform duration-160 group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>
            )}

            {/* Loading State */}
            {loading && (
              <div
                role="status"
                className="pg-glass-panel pg-scan-surface pg-animate-result rounded-[20px] px-6 sm:px-10 py-14 flex flex-col items-center text-center gap-4"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--pg-border-strong)] bg-[rgba(175,199,238,0.14)]">
                  <FileText className="h-6 w-6 text-[var(--pg-primary)]" aria-hidden="true" />
                </div>
                <div className="space-y-3 w-full max-w-xs">
                  <p className="font-display text-[20px] font-semibold text-[var(--pg-text-primary)]">
                    Reading your policies…
                  </p>
                  <div className="pg-scan-line w-full" aria-hidden="true" />
                </div>
              </div>
            )}

            {/* Verdict Result Panel */}
            {trace && verdictStyle && !loading && (
              <article
                style={{
                  backgroundColor: verdictStyle.glass,
                  borderColor: verdictStyle.border,
                  boxShadow: 'var(--pg-shadow-elevated)',
                }}
                className="pg-animate-result backdrop-blur-2xl rounded-[20px] border p-5 sm:p-7 space-y-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <VerdictSeal verdict={trace.assessment.verdict} size={64} />
                  <div className="space-y-1 min-w-0">
                    <h2
                      style={{ color: verdictStyle.fg }}
                      className="font-display text-[28px] sm:text-[34px] font-semibold leading-[1.1]"
                    >
                      {trace.assessment.verdict}
                    </h2>
                    <p className="text-[13.5px] text-[var(--pg-text-secondary)] line-clamp-2">
                      {trace.proposal}
                    </p>
                  </div>
                </div>

                <div className="border-t border-[var(--pg-divider)] pt-5 space-y-4">
                  <div className="space-y-1">
                    <h3 className="text-[14px] font-semibold text-[var(--pg-text-secondary)]">
                      Why?
                    </h3>
                    <p className="text-[15px] leading-[1.65] text-[var(--pg-text-primary)]">
                      {trace.assessment.reasoning}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <h3 className="text-[14px] font-semibold text-[var(--pg-text-secondary)]">
                      Recommended next step
                    </h3>
                    <p className="text-[15px] leading-[1.6] font-medium text-[var(--pg-text-primary)]">
                      {trace.assessment.recommended_next_step}
                    </p>
                  </div>

                  {trace.assessment.required_approver && (
                    <div className="flex items-start gap-2.5 rounded-[12px] bg-[rgba(41,45,53,0.52)] border border-[var(--pg-border-subtle)] px-4 py-3 text-[14px] text-[var(--pg-text-primary)]">
                      <UserCheck className="h-4 w-4 shrink-0 mt-0.5 text-[var(--pg-primary)]" aria-hidden="true" />
                      <div>
                        <span className="font-semibold">Approval needed from: </span>
                        <span>{trace.assessment.required_approver}</span>
                      </div>
                    </div>
                  )}

                  {trace.assessment.missing_information.length > 0 && (
                    <div className="space-y-1.5">
                      <h3 className="text-[14px] font-semibold text-[var(--pg-text-secondary)]">
                        Details to include
                      </h3>
                      <ul className="space-y-1 pl-5 list-disc text-[14px] leading-[1.55] text-[var(--pg-text-secondary)]">
                        {trace.assessment.missing_information.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Expandable Citations */}
                <div className="border-t border-[var(--pg-divider)] pt-4 space-y-2">
                  <button
                    type="button"
                    aria-expanded={evidenceOpen}
                    aria-controls="policy-evidence-panel"
                    onClick={() => setEvidenceOpen((open) => !open)}
                    className="inline-flex items-center gap-2 rounded-[10px] px-2.5 py-1.5 -ml-2.5 text-[14px] font-semibold text-[var(--pg-text-primary)] hover:bg-[rgba(210,215,225,0.10)] cursor-pointer transition-colors"
                  >
                    <Bookmark className="h-4 w-4 text-[var(--pg-primary)]" aria-hidden="true" />
                    <span>View supporting policy quotes</span>
                    <ChevronDown
                      className={`h-4 w-4 text-[var(--pg-text-muted)] transition-transform duration-200 ${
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
                      <div className="pt-2 space-y-3">
                        {trace.assessment.citations.length === 0 ? (
                          <p className="rounded-[12px] bg-[rgba(41,45,53,0.48)] border border-[var(--pg-border-subtle)] px-4 py-3 text-[13.5px] text-[var(--pg-text-secondary)]">
                            No matching policy passage was found for this request. Check with your manager or policy owner before proceeding.
                          </p>
                        ) : (
                          trace.assessment.citations.map((cit, idx) => {
                            const snap = trace.selectedEvidence.find((e) => e.chunk_id === cit.chunk_id);
                            return (
                              <figure
                                key={`${cit.chunk_id}-${idx}`}
                                className="rounded-[14px] bg-[rgba(41,45,53,0.56)] border border-[var(--pg-border-subtle)] p-4 space-y-2.5"
                              >
                                <figcaption className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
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
                                    className="pg-btn pg-btn-glass inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[12px] font-semibold cursor-pointer shrink-0"
                                  >
                                    <Eye className="h-3.5 w-3.5 text-[var(--pg-primary)]" aria-hidden="true" />
                                    <span>Open PDF</span>
                                  </button>
                                </figcaption>

                                <blockquote className="rounded-[10px] bg-[rgba(72,77,89,0.34)] border border-[var(--pg-border-subtle)] p-3 text-[14px] leading-[1.6]">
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

                <div className="border-t border-[var(--pg-divider)] pt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <p className="text-[12.5px] text-[var(--pg-text-muted)]">
                    A person makes the final decision.
                  </p>
                  <button
                    type="button"
                    onClick={handleResetToEditor}
                    className="pg-btn pg-btn-primary inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 min-h-[42px] text-[14px] font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Check another proposal</span>
                  </button>
                </div>
              </article>
            )}
          </div>
        </section>

        {/* Right Quick Stats Frosted-Glass Panel (100% real live database values) */}
        <aside
          aria-label="Quick statistics"
          className="xl:col-span-4 pg-glass-panel rounded-[20px] p-5 sm:p-6 flex flex-col justify-between gap-5 min-w-0"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-2 font-display text-[17px] font-semibold text-[var(--pg-text-primary)]">
              <BarChart3 className="h-4.5 w-4.5 text-[var(--pg-text-primary)]" aria-hidden="true" />
              <span>Quick Stats</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)] cursor-pointer transition-colors whitespace-nowrap"
            >
              <span>View details</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-[auto_1fr] items-center gap-5 py-1">
            {/* Real Compliance Rate Ring */}
            <div className="relative flex h-[112px] w-[112px] items-center justify-center shrink-0">
              <svg
                width="112"
                height="112"
                viewBox="0 0 112 112"
                className="-rotate-90"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="pgSilverRing" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#AFC7EE" />
                    <stop offset="100%" stopColor="#45C69A" />
                  </linearGradient>
                </defs>
                <circle
                  cx="56"
                  cy="56"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(210, 215, 225, 0.16)"
                  strokeWidth="8"
                />
                <circle
                  cx="56"
                  cy="56"
                  r={ringRadius}
                  fill="none"
                  stroke={stats.complianceRate !== null ? 'url(#pgSilverRing)' : 'rgba(210,215,225,0.22)'}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringOffset}
                  className="transition-all duration-500"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
                <span className="font-display text-[22px] font-semibold leading-none tabular-nums text-[var(--pg-text-primary)]">
                  {stats.complianceRate !== null ? `${stats.complianceRate}%` : '—'}
                </span>
                <span className="text-[11px] leading-tight text-[var(--pg-text-secondary)] mt-1">
                  Compliance
                  <br />
                  Rate
                </span>
              </div>
            </div>

            {/* Real Policy & Check Counts */}
            <div className="space-y-4 min-w-0">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[rgba(210,215,225,0.12)] border border-[var(--pg-border-subtle)] text-[var(--pg-text-primary)] shrink-0">
                  <FileText className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="font-display text-[22px] font-semibold leading-none tabular-nums text-[var(--pg-text-primary)]">
                    {stats.policyCount.toLocaleString()}
                  </div>
                  <div className="text-[12.5px] text-[var(--pg-text-secondary)] mt-0.5">
                    {stats.policyCount === 1 ? 'Policy' : 'Policies'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[rgba(210,215,225,0.12)] border border-[var(--pg-border-subtle)] text-[var(--pg-text-primary)] shrink-0">
                  <Clock className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="font-display text-[22px] font-semibold leading-none tabular-nums text-[var(--pg-text-primary)]">
                    {stats.totalChecks.toLocaleString()}
                  </div>
                  <div className="text-[12.5px] text-[var(--pg-text-secondary)] mt-0.5">
                    {stats.totalChecks === 1 ? 'Check' : 'Checks'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 7-Day Activity Sparkline (strictly from real check history) */}
          <div className="space-y-2.5 pt-2 border-t border-[var(--pg-divider)]">
            <svg
              viewBox="0 0 220 44"
              className="w-full h-11 overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="pgSparkStroke" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#9299A8" />
                  <stop offset="55%" stopColor="#AFC7EE" />
                  <stop offset="100%" stopColor="#E3E7F0" />
                </linearGradient>
              </defs>
              <path
                d={stats.sparkline}
                fill="none"
                stroke="url(#pgSparkStroke)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>

            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="inline-flex items-center gap-1.5 text-[var(--pg-compliant)] font-medium">
                <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="tabular-nums">
                  {stats.checksLast7Days} {stats.checksLast7Days === 1 ? 'check' : 'checks'} in 7d
                </span>
              </span>
              <span className="text-[var(--pg-text-muted)] tabular-nums truncate">
                {recentAssessments.length > 0
                  ? `${stats.compliantCount} OK · ${stats.approvalCount} approval · ${stats.nonCompliantCount} no`
                  : 'No checks recorded yet'}
              </span>
            </div>
          </div>
        </aside>
      </div>

      {/* BOTTOM ROW: "Try a scenario" + Domain Filter Tabs + Silver Photographic Cards */}
      <section className="space-y-4" aria-label="Example policy scenarios">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="inline-flex items-center gap-2.5 font-display text-[19px] font-semibold text-[var(--pg-text-primary)]">
            <LayoutGrid className="h-4.5 w-4.5 text-[var(--pg-text-primary)]" aria-hidden="true" />
            <span>Try a scenario</span>
          </h2>

          <div
            role="tablist"
            aria-label="Filter scenarios"
            className="inline-flex flex-wrap items-center gap-1 rounded-[14px] p-1 bg-[rgba(41,45,53,0.52)] border border-[var(--pg-border-subtle)] self-start sm:self-auto"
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
                  className={`pg-chip inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-[13px] font-medium whitespace-nowrap cursor-pointer ${
                    active
                      ? 'pg-glass-active text-[var(--pg-text-primary)] font-semibold'
                      : 'text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)]'
                  }`}
                >
                  {Icon && (
                    <Icon
                      className={`h-3.5 w-3.5 ${
                        active ? 'text-[var(--pg-primary)]' : 'text-[var(--pg-silver-soft)]'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div
          key={scenarioGroup}
          className="grid grid-cols-1 md:grid-cols-3 gap-4"
        >
          {activeScenarios.map((ex, idx) => {
            const Icon = ex.Icon;
            const stagger =
              idx === 0 ? 'pg-stagger-1' : idx === 1 ? 'pg-stagger-2' : 'pg-stagger-3';

            return (
              <button
                key={ex.id}
                type="button"
                onClick={() => handleExampleClick(ex)}
                className={`pg-card-interactive ${stagger} group relative overflow-hidden rounded-[18px] border border-[var(--pg-border)] text-left flex flex-col justify-between p-5 min-h-[168px] cursor-pointer bg-[#484D59] shadow-[var(--pg-shadow-glass)]`}
              >
                {/* Monochrome Silver Background Photograph + Measured Readability Scrim */}
                <img
                  src={ex.image}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-55 transition-transform duration-300 group-hover:scale-105"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#292D35]/92 via-[#343943]/78 to-[#343943]/30"
                />

                {/* Top Icon Tile */}
                <div className="relative z-10 flex h-10 w-10 items-center justify-center rounded-[12px] bg-[rgba(210,215,225,0.18)] border border-[rgba(226,231,240,0.28)] text-[var(--pg-text-primary)] backdrop-blur-md">
                  <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                </div>

                {/* Copy & Bottom Action Row */}
                <div className="relative z-10 space-y-2 pt-5">
                  <div className="space-y-0.5">
                    <div className="font-display text-[17px] font-semibold text-[var(--pg-text-primary)]">
                      {ex.label}
                    </div>
                    <p className="text-[13.5px] leading-[1.45] text-[var(--pg-text-secondary)] max-w-[260px]">
                      &ldquo;{ex.prompt}&rdquo;
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1.5">
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--pg-text-primary)] group-hover:text-[var(--pg-primary)] transition-colors">
                      <span>Try scenario</span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform duration-160 group-hover:translate-x-0.5" aria-hidden="true" />
                    </span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[rgba(226,231,240,0.34)] bg-[rgba(41,45,53,0.48)] text-[var(--pg-text-primary)] transition-colors group-hover:bg-[rgba(226,231,240,0.22)]">
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
