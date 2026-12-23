import type {
  ClassMetrics,
  EvaluationCaseResult,
  EvaluationMetricsSummary,
  Verdict,
} from '../types';

const VERDICTS: Verdict[] = ['Compliant', 'Non-Compliant', 'Requires Approval'];

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function computeReciprocalRank(
  rankedItems: Array<{ documentName: string; sectionClause?: string }>,
  expectedDocs: string[],
  expectedClauses: string[]
): number {
  if (expectedDocs.length === 0) return 0;
  for (let i = 0; i < rankedItems.length; i++) {
    const item = rankedItems[i];
    const docMatch = expectedDocs.some((d) => item.documentName === d);
    const clauseMatch =
      expectedClauses.length === 0 ||
      expectedClauses.some((c) => (item.sectionClause || '').toLowerCase().includes(c.toLowerCase()));
    if (docMatch && clauseMatch) {
      return 1 / (i + 1);
    }
  }
  // Secondary match: document only
  for (let i = 0; i < rankedItems.length; i++) {
    if (expectedDocs.some((d) => rankedItems[i].documentName === d)) {
      return 1 / (i + 1);
    }
  }
  return 0;
}

export function computeEvaluationMetrics(results: EvaluationCaseResult[]): EvaluationMetricsSummary {
  const totalCases = results.length;
  const completed = results.filter((r) => r.predictedVerdict !== null && !r.error);
  const errorCases = results.filter((r) => Boolean(r.error)).length;
  const skippedCases = totalCases - completed.length - errorCases;
  const correctCount = completed.filter((r) => r.correct).length;
  const accuracy = completed.length > 0 ? correctCount / completed.length : 0;

  // Confusion matrix: rows = expected, cols = predicted
  const confusionMatrix: Record<Verdict, Record<Verdict, number>> = {
    Compliant: { Compliant: 0, 'Non-Compliant': 0, 'Requires Approval': 0 },
    'Non-Compliant': { Compliant: 0, 'Non-Compliant': 0, 'Requires Approval': 0 },
    'Requires Approval': { Compliant: 0, 'Non-Compliant': 0, 'Requires Approval': 0 },
  };

  for (const r of completed) {
    if (r.predictedVerdict) {
      confusionMatrix[r.expectedVerdict][r.predictedVerdict] += 1;
    }
  }

  // Per-class precision, recall, F1
  const perClass = {} as Record<Verdict, ClassMetrics>;
  for (const v of VERDICTS) {
    const tp = confusionMatrix[v][v];
    const support = VERDICTS.reduce((sum, p) => sum + confusionMatrix[v][p], 0);
    const predictedCount = VERDICTS.reduce((sum, e) => sum + confusionMatrix[e][v], 0);
    const precision = predictedCount > 0 ? tp / predictedCount : 0;
    const recall = support > 0 ? tp / support : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    perClass[v] = {
      precision: Number(precision.toFixed(4)),
      recall: Number(recall.toFixed(4)),
      f1: Number(f1.toFixed(4)),
      support,
      predictedCount,
      truePositives: tp,
    };
  }

  // Retrieval metrics (only over cases with expected documents)
  const retrievalCases = completed.filter((r) => !r.expectEvidenceGap && r.expectedDocuments.length > 0);
  const retrievalDenominator = retrievalCases.length;
  const hitRateBeforeRerank =
    retrievalDenominator > 0 ? retrievalCases.filter((r) => r.hitBeforeRerank).length / retrievalDenominator : 0;
  const hitRateAfterRerank =
    retrievalDenominator > 0 ? retrievalCases.filter((r) => r.hitAfterRerank).length / retrievalDenominator : 0;
  const mrrBeforeRerank =
    retrievalDenominator > 0
      ? retrievalCases.reduce((sum, r) => sum + (r.mrrBeforeRerank ?? 0), 0) / retrievalDenominator
      : 0;
  const mrrAfterRerank =
    retrievalDenominator > 0
      ? retrievalCases.reduce((sum, r) => sum + (r.mrrAfterRerank ?? 0), 0) / retrievalDenominator
      : 0;

  // Citation correctness
  const citationDenominator = completed.length;
  const citationCorrectness =
    citationDenominator > 0 ? completed.filter((r) => r.citationsVerified).length / citationDenominator : 0;

  // Latency
  const latencies = completed.map((r) => r.latencyMs).filter((n) => n >= 0);
  const meanLatencyMs = latencies.length > 0 ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;
  const p95LatencyMs = Math.round(percentile(latencies, 95));

  // Fairness consistency
  const byFairnessGroup = new Map<string, EvaluationCaseResult[]>();
  for (const r of completed) {
    if (!r.fairnessGroup) continue;
    const list = byFairnessGroup.get(r.fairnessGroup) ?? [];
    list.push(r);
    byFairnessGroup.set(r.fairnessGroup, list);
  }
  let fairnessPairsTested = 0;
  let fairnessPairsConsistent = 0;
  for (const group of byFairnessGroup.values()) {
    if (group.length >= 2) {
      fairnessPairsTested += 1;
      const firstVerdict = group[0].predictedVerdict;
      if (group.every((g) => g.predictedVerdict === firstVerdict)) {
        fairnessPairsConsistent += 1;
      }
    }
  }

  return {
    totalCases,
    completedCases: completed.length,
    errorCases,
    skippedCases,
    accuracy: Number(accuracy.toFixed(4)),
    correctCount,
    perClass,
    confusionMatrix,
    retrievalDenominator,
    hitRateBeforeRerank: Number(hitRateBeforeRerank.toFixed(4)),
    hitRateAfterRerank: Number(hitRateAfterRerank.toFixed(4)),
    mrrBeforeRerank: Number(mrrBeforeRerank.toFixed(4)),
    mrrAfterRerank: Number(mrrAfterRerank.toFixed(4)),
    citationDenominator,
    citationCorrectness: Number(citationCorrectness.toFixed(4)),
    meanLatencyMs,
    p95LatencyMs,
    fairnessPairsTested,
    fairnessPairsConsistent,
  };
}
