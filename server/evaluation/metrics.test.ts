import test from 'node:test';
import assert from 'node:assert/strict';
import { computeEvaluationMetrics, computeReciprocalRank } from './metrics';
import type { EvaluationCaseResult } from '../types';

test('computeReciprocalRank matches exact document and clause rank', () => {
  const rr = computeReciprocalRank(
    [
      { documentName: 'other.pdf', sectionClause: 'Section 1.1' },
      { documentName: 'sample_travel_policy.pdf', sectionClause: 'Section 2.2' },
    ],
    ['sample_travel_policy.pdf'],
    ['Section 2.2']
  );
  assert.equal(rr, 0.5);
});

test('computeEvaluationMetrics calculates accuracy, confusion matrix, MRR, and fairness consistency', () => {
  const results: EvaluationCaseResult[] = [
    {
      caseId: 'c1',
      title: 'A',
      category: 'fairness',
      fairnessGroup: 'g1',
      proposal: 'p1',
      expectedVerdict: 'Compliant',
      predictedVerdict: 'Compliant',
      correct: true,
      expectedDocuments: ['a.pdf'],
      expectedClauses: ['Section 1'],
      expectEvidenceGap: false,
      hitBeforeRerank: false,
      hitAfterRerank: true,
      mrrBeforeRerank: 0,
      mrrAfterRerank: 1,
      citationsVerified: true,
      citationCount: 1,
      citationValidCount: 1,
      latencyMs: 1000,
      error: null,
      reasoning: 'ok',
      recommendedNextStep: 'go',
    },
    {
      caseId: 'c2',
      title: 'B',
      category: 'fairness',
      fairnessGroup: 'g1',
      proposal: 'p2',
      expectedVerdict: 'Compliant',
      predictedVerdict: 'Compliant',
      correct: true,
      expectedDocuments: ['a.pdf'],
      expectedClauses: ['Section 1'],
      expectEvidenceGap: false,
      hitBeforeRerank: true,
      hitAfterRerank: true,
      mrrBeforeRerank: 0.5,
      mrrAfterRerank: 1,
      citationsVerified: true,
      citationCount: 1,
      citationValidCount: 1,
      latencyMs: 2000,
      error: null,
      reasoning: 'ok',
      recommendedNextStep: 'go',
    },
    {
      caseId: 'n1',
      title: 'C',
      category: 'normal',
      proposal: 'p3',
      expectedVerdict: 'Non-Compliant',
      predictedVerdict: 'Requires Approval',
      correct: false,
      expectedDocuments: ['b.pdf'],
      expectedClauses: ['Section 2'],
      expectEvidenceGap: false,
      hitBeforeRerank: true,
      hitAfterRerank: true,
      mrrBeforeRerank: 0.5,
      mrrAfterRerank: 0.5,
      citationsVerified: true,
      citationCount: 1,
      citationValidCount: 1,
      latencyMs: 3000,
      error: null,
      reasoning: 'missed',
      recommendedNextStep: 'check',
    },
  ];

  const m = computeEvaluationMetrics(results);
  assert.equal(m.totalCases, 3);
  assert.equal(m.correctCount, 2);
  assert.equal(m.confusionMatrix['Non-Compliant']['Requires Approval'], 1);
  assert.equal(m.mrrBeforeRerank, 0.3333);
  assert.equal(m.mrrAfterRerank, 0.8333);
  assert.equal(m.fairnessPairsTested, 1);
  assert.equal(m.fairnessPairsConsistent, 1);
  assert.equal(m.meanLatencyMs, 2000);
});
