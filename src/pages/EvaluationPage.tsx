import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronDown, ChevronUp, Loader2, Play } from 'lucide-react';
import { api } from '../api/client';
import { VerdictIndicator } from '../components/VerdictBadge';
import type { EvaluationCase, EvaluationCaseResult, EvaluationRunRecord, Verdict } from '../types';

const VERDICTS: Verdict[] = ['Compliant', 'Non-Compliant', 'Requires Approval'];

export function EvaluationPage({
  onToast,
}: {
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [cases, setCases] = useState<EvaluationCase[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [latestRun, setLatestRun] = useState<EvaluationRunRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; lastTitle?: string } | null>(null);
  const [filterFailedOnly, setFilterFailedOnly] = useState(false);
  const [expandedCase, setExpandedCase] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadSuite() {
    setError(null);
    try {
      const data = await api.getEvaluationSuite();
      setCases(data.cases);
      setCounts(data.counts);
      setLatestRun(data.latestRun);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load evaluation suite.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadSuite();
  }, []);

  async function startEvaluation(limit?: number) {
    setRunning(true);
    setError(null);
    setProgress({ done: 0, total: limit ?? cases.length });
    try {
      await api.runEvaluationStream(limit, {
        onStart: (total) => setProgress({ done: 0, total }),
        onProgress: (done, total, result) =>
          setProgress({ done, total, lastTitle: result.title }),
        onDone: (run) => {
          setLatestRun(run);
          onToast('success', `Evaluation ${run.status}: ${run.metrics.correctCount}/${run.metrics.completedCases} passed.`);
        },
        onError: (msg) => {
          setError(msg);
          onToast('error', msg);
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Evaluation run failed.';
      setError(msg);
      onToast('error', msg);
    } finally {
      setRunning(false);
      setProgress(null);
    }
  }

  const metrics = latestRun?.metrics;
  const retrievalChartData = metrics
    ? [
        {
          metric: 'Hit Rate (%)',
          BeforeRerank: Number((metrics.hitRateBeforeRerank * 100).toFixed(1)),
          AfterRerank: Number((metrics.hitRateAfterRerank * 100).toFixed(1)),
        },
        {
          metric: 'MRR (%)',
          BeforeRerank: Number((metrics.mrrBeforeRerank * 100).toFixed(1)),
          AfterRerank: Number((metrics.mrrAfterRerank * 100).toFixed(1)),
        },
      ]
    : [];

  const displayedResults: EvaluationCaseResult[] = latestRun
    ? filterFailedOnly
      ? latestRun.results.filter((r) => !r.correct || r.error)
      : latestRun.results
    : [];

  const statusLabel = running
    ? 'Running'
    : !latestRun
      ? 'Not evaluated'
      : latestRun.status === 'completed'
        ? 'Completed'
        : latestRun.status === 'partial'
          ? 'Partially completed'
          : 'Failed';

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[var(--pg-divider)] pb-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2.5 text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)]">
            <span>Benchmark & QA</span>
            <span className="text-[var(--pg-border)]" aria-hidden="true">
              ·
            </span>
            <span
              style={{
                color: running
                  ? 'var(--pg-approval)'
                  : latestRun?.status === 'completed'
                    ? 'var(--pg-compliant)'
                    : 'var(--pg-text-secondary)',
              }}
            >
              {statusLabel}
            </span>
          </div>
          <h1 className="font-serif text-[32px] sm:text-[38px] font-medium leading-[1.12] text-[var(--pg-text-primary)]">
            Evaluation Dashboard
          </h1>
          <p className="text-[15px] text-[var(--pg-text-secondary)] max-w-2xl leading-relaxed">
            Frozen {cases.length || 30}-case balanced test suite ({counts['Compliant'] ?? 10}{' '}
            Compliant · {counts['Non-Compliant'] ?? 10} Non-Compliant ·{' '}
            {counts['Requires Approval'] ?? 10} Requires Approval). Only real measured runs are shown.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={running}
            onClick={() => void startEvaluation(6)}
            className="pg-btn inline-flex items-center gap-1.5 rounded-md border border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--pg-text-primary)] hover:border-[var(--pg-accent)] disabled:opacity-50 cursor-pointer"
          >
            {running ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Quick sample (6)
          </button>
          <button
            type="button"
            disabled={running}
            onClick={() => void startEvaluation()}
            className="pg-btn inline-flex items-center gap-1.5 rounded-md bg-[var(--pg-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--pg-primary-fg)] hover:bg-[var(--pg-primary-hover)] disabled:opacity-50 cursor-pointer"
          >
            {running ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Run full suite ({cases.length || 30})
          </button>
        </div>
      </header>

      {running && progress && (
        <section aria-live="polite" className="pg-paper rounded-lg p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--pg-text-primary)]">
            <span className="truncate">
              Executing live evaluation… {progress.lastTitle ? `Last: ${progress.lastTitle}` : ''}
            </span>
            <span className="font-mono tabular-nums text-[var(--pg-accent-dark)] dark:text-[var(--pg-accent)] shrink-0">
              {progress.done}/{progress.total}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[var(--pg-divider)] overflow-hidden">
            <div
              className="h-full bg-[var(--pg-primary)] transition-all duration-300"
              style={{
                width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%`,
              }}
            />
          </div>
        </section>
      )}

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

      {loading ? (
        <div className="p-12 text-center text-sm text-[var(--pg-text-secondary)] flex items-center justify-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading evaluation suite…
        </div>
      ) : latestRun && metrics ? (
        <div className="space-y-6">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              {
                label: 'Accuracy',
                value: `${(metrics.accuracy * 100).toFixed(1)}%`,
                sub: `${metrics.correctCount}/${metrics.completedCases} passed`,
              },
              {
                label: 'Citation Accuracy',
                value: `${(metrics.citationCorrectness * 100).toFixed(1)}%`,
                sub: `n = ${metrics.citationDenominator}`,
              },
              {
                label: 'MRR After Rerank',
                value: metrics.mrrAfterRerank.toFixed(3),
                sub: `from ${metrics.mrrBeforeRerank.toFixed(3)}`,
              },
              {
                label: 'Mean / p95 Latency',
                value: `${(metrics.meanLatencyMs / 1000).toFixed(2)}s`,
                sub: `p95 ${(metrics.p95LatencyMs / 1000).toFixed(2)}s`,
              },
              {
                label: 'Errors / Fairness',
                value: `${metrics.errorCases} err`,
                sub: `Pairs ${metrics.fairnessPairsConsistent}/${metrics.fairnessPairsTested}`,
              },
            ].map((k) => (
              <div key={k.label} className="pg-surface-elevated rounded-lg p-4">
                <div className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--pg-text-muted)]">
                  {k.label}
                </div>
                <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[var(--pg-text-primary)]">
                  {k.value}
                </div>
                <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--pg-text-secondary)]">
                  {k.sub}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="pg-paper rounded-lg p-5 space-y-3">
              <h2 className="font-serif text-xl font-medium text-[var(--pg-text-primary)]">
                Retrieval Before vs. After Reranking
              </h2>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={retrievalChartData}
                    margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--pg-divider)" />
                    <XAxis dataKey="metric" tick={{ fontSize: 12, fill: 'var(--pg-text-secondary)' }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: 'var(--pg-text-secondary)' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--pg-surface)',
                        borderColor: 'var(--pg-border)',
                        borderRadius: '6px',
                        fontSize: '12px',
                        color: 'var(--pg-text-primary)',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="BeforeRerank"
                      name="Before Rerank"
                      fill="var(--pg-chart-before)"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="AfterRerank"
                      name="After Rerank"
                      fill="var(--pg-chart-after)"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="pg-paper rounded-lg p-5 space-y-4">
              <h2 className="font-serif text-xl font-medium text-[var(--pg-text-primary)]">
                Confusion Matrix
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--pg-divider)] text-[var(--pg-text-muted)] font-mono uppercase text-[10.5px]">
                      <th className="py-2 pr-3 text-left">Expected \ Pred</th>
                      {VERDICTS.map((v) => (
                        <th key={v} className="py-2 px-2 text-center whitespace-nowrap">
                          {v === 'Requires Approval' ? 'Approval' : v}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--pg-divider)]">
                    {VERDICTS.map((exp) => (
                      <tr key={exp}>
                        <td className="py-2.5 pr-3 font-medium text-[var(--pg-text-primary)] whitespace-nowrap">
                          {exp}
                        </td>
                        {VERDICTS.map((pred) => {
                          const count = metrics.confusionMatrix[exp]?.[pred] ?? 0;
                          const isDiag = exp === pred;
                          return (
                            <td
                              key={pred}
                              style={
                                isDiag && count > 0
                                  ? {
                                      backgroundColor: 'var(--pg-compliant-bg)',
                                      color: 'var(--pg-compliant)',
                                    }
                                  : !isDiag && count > 0
                                    ? {
                                        backgroundColor: 'var(--pg-non-compliant-bg)',
                                        color: 'var(--pg-non-compliant)',
                                      }
                                    : undefined
                              }
                              className="py-2.5 px-2 text-center font-mono tabular-nums font-semibold rounded-[3px] text-[var(--pg-text-muted)]"
                            >
                              {count}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="pt-3 border-t border-[var(--pg-divider)] overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="font-mono text-[10.5px] uppercase text-[var(--pg-text-muted)]">
                      <th className="py-1 text-left">Class</th>
                      <th className="py-1 text-right">Prec</th>
                      <th className="py-1 text-right">Recall</th>
                      <th className="py-1 text-right">F1</th>
                      <th className="py-1 text-right">N</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--pg-divider)] font-mono tabular-nums">
                    {VERDICTS.map((v) => {
                      const cm = metrics.perClass[v];
                      return (
                        <tr key={v}>
                          <td className="py-1.5 font-sans text-[var(--pg-text-primary)]">{v}</td>
                          <td className="py-1.5 text-right">{(cm.precision * 100).toFixed(1)}%</td>
                          <td className="py-1.5 text-right">{(cm.recall * 100).toFixed(1)}%</td>
                          <td className="py-1.5 text-right font-semibold">{(cm.f1 * 100).toFixed(1)}%</td>
                          <td className="py-1.5 text-right text-[var(--pg-text-muted)]">{cm.support}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* Case Results */}
          <section className="pg-paper rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--pg-divider)] flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-xl font-medium text-[var(--pg-text-primary)]">
                Case Results ({latestRun.promptVersion})
              </h2>
              <button
                type="button"
                onClick={() => setFilterFailedOnly((v) => !v)}
                className={`pg-btn rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  filterFailedOnly
                    ? 'border-[var(--pg-non-compliant-border)] bg-[var(--pg-non-compliant-bg)] text-[var(--pg-non-compliant)]'
                    : 'border-[var(--pg-border)] bg-[var(--pg-surface-elevated)] text-[var(--pg-text-primary)]'
                }`}
              >
                {filterFailedOnly ? 'Showing failed / errors only' : 'Filter failed cases'}
              </button>
            </div>
            <div className="divide-y divide-[var(--pg-divider)]">
              {displayedResults.map((r) => {
                const isOpen = expandedCase === r.caseId;
                return (
                  <div key={r.caseId}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setExpandedCase(isOpen ? null : r.caseId)}
                      className="w-full px-5 py-3 flex items-center justify-between gap-4 text-left hover:bg-[var(--pg-surface-elevated)] transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[13.5px] font-medium text-[var(--pg-text-primary)]">
                          <span className="font-mono text-xs text-[var(--pg-text-muted)]">{r.caseId}</span>
                          <span className="truncate">{r.title}</span>
                          <span className="text-xs text-[var(--pg-text-muted)]">· {r.category}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--pg-text-secondary)]">
                          <span>Expected: {r.expectedVerdict}</span>
                          <span>·</span>
                          <span>Predicted: {r.predictedVerdict ?? 'Error'}</span>
                          <span>·</span>
                          <span
                            style={{
                              color: r.correct ? 'var(--pg-compliant)' : 'var(--pg-non-compliant)',
                            }}
                            className="font-semibold"
                          >
                            {r.error ? 'Error' : r.correct ? 'Pass' : 'Mismatch'}
                          </span>
                        </div>
                      </div>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 text-[var(--pg-text-muted)] shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[var(--pg-text-muted)] shrink-0" aria-hidden="true" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="px-5 py-3.5 bg-[var(--pg-surface-elevated)] border-t border-[var(--pg-divider)] text-xs space-y-2 text-[var(--pg-text-secondary)]">
                        <p>
                          <strong className="text-[var(--pg-text-primary)]">Proposal:</strong> {r.proposal}
                        </p>
                        {r.error ? (
                          <p style={{ color: 'var(--pg-non-compliant)' }}>
                            <strong>Error:</strong> {r.error}
                          </p>
                        ) : (
                          <>
                            <p>
                              <strong className="text-[var(--pg-text-primary)]">Reasoning:</strong>{' '}
                              {r.reasoning}
                            </p>
                            <p>
                              <strong className="text-[var(--pg-text-primary)]">Next step:</strong>{' '}
                              {r.recommendedNextStep}
                            </p>
                            <p className="font-mono tabular-nums text-[var(--pg-text-muted)]">
                              Citations: {r.citationValidCount}/{r.citationCount} · Latency:{' '}
                              {r.latencyMs}ms · MRR {r.mrrBeforeRerank ?? 'N/A'} →{' '}
                              {r.mrrAfterRerank ?? 'N/A'}
                            </p>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      ) : (
        /* Not Evaluated Yet: Clean Frozen Suite Overview */
        <section className="pg-paper rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--pg-divider)] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-xl font-medium text-[var(--pg-text-primary)]">
                Frozen Test Suite ({cases.length} cases)
              </h2>
              <p className="text-xs text-[var(--pg-text-secondary)] mt-0.5">
                No live evaluation run is recorded yet. Trigger a quick sample or full suite above
                to generate real accuracy, citation, and retrieval metrics.
              </p>
            </div>
            <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--pg-text-muted)] border border-[var(--pg-border)] rounded px-2.5 py-1">
              Not evaluated
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12.5px] border-collapse">
              <thead className="bg-[var(--pg-surface-elevated)] border-b border-[var(--pg-divider)] font-mono uppercase text-[10.5px] tracking-wider text-[var(--pg-text-muted)]">
                <tr>
                  <th className="py-2.5 px-4 whitespace-nowrap">ID</th>
                  <th className="py-2.5 px-4">Case</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Category</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Expected Verdict</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--pg-divider)]">
                {cases.map((tc) => (
                  <tr
                    key={tc.id}
                    className="hover:bg-[var(--pg-surface-elevated)]/70 transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono text-xs text-[var(--pg-text-muted)] whitespace-nowrap">
                      {tc.id}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-[var(--pg-text-primary)]">
                      {tc.title}
                    </td>
                    <td className="py-2.5 px-4 text-[var(--pg-text-secondary)] whitespace-nowrap">
                      {tc.category}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <VerdictIndicator verdict={tc.expectedVerdict} size="sm" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
