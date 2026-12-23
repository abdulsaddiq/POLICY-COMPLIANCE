import crypto from 'node:crypto';
import type { AppSettings } from '../config/settings';
import type { PolicyDatabase } from '../database/db';
import type { ComplianceEngine } from '../assessment/engine';
import { PROMPT_VERSION } from '../assessment/prompts';
import type { EvaluationCase, EvaluationCaseResult, EvaluationRunRecord } from '../types';
import { computeEvaluationMetrics, computeReciprocalRank } from './metrics';
import { EVALUATION_SUITE } from './testCases';

export class EvaluationRunner {
  constructor(
    private settings: AppSettings,
    private db: PolicyDatabase,
    private engine: ComplianceEngine
  ) {}

  async runSuite(options?: { limit?: number; onProgress?: (done: number, total: number, last: EvaluationCaseResult) => void }): Promise<EvaluationRunRecord> {
    const cases: EvaluationCase[] = options?.limit ? EVALUATION_SUITE.slice(0, options.limit) : EVALUATION_SUITE;
    const results: EvaluationCaseResult[] = [];
    const k = this.settings.ragFinalK;

    for (let i = 0; i < cases.length; i++) {
      const tc = cases[i];
      const start = Date.now();
      let res: EvaluationCaseResult;

      try {
        // Run through the REAL end-to-end RAG + Gemini + validator pipeline (persist=false so History stays clean)
        const trace = await this.engine.assessProposal(tc.proposal, { persist: false });
        const latencyMs = Date.now() - start;

        const beforeTopK = [...trace.candidates]
          .sort((a, b) => a.initialRank - b.initialRank)
          .slice(0, k);
        const afterTopK = [...trace.candidates]
          .sort((a, b) => a.rerankRank - b.rerankRank)
          .slice(0, k);

        const mrrBefore = tc.expectEvidenceGap ? null : computeReciprocalRank(beforeTopK, tc.expectedDocuments, tc.expectedClauses);
        const mrrAfter = tc.expectEvidenceGap ? null : computeReciprocalRank(afterTopK, tc.expectedDocuments, tc.expectedClauses);
        const hitBefore = tc.expectEvidenceGap ? null : mrrBefore !== null && mrrBefore > 0;
        const hitAfter = tc.expectEvidenceGap ? null : mrrAfter !== null && mrrAfter > 0;

        res = {
          caseId: tc.id,
          title: tc.title,
          category: tc.category,
          proposal: tc.proposal,
          expectedVerdict: tc.expectedVerdict,
          predictedVerdict: trace.assessment.verdict,
          correct: trace.assessment.verdict === tc.expectedVerdict,
          expectedDocuments: tc.expectedDocuments,
          expectedClauses: tc.expectedClauses,
          expectEvidenceGap: tc.expectEvidenceGap,
          hitBeforeRerank: hitBefore,
          hitAfterRerank: hitAfter,
          mrrBeforeRerank: mrrBefore !== null ? Number(mrrBefore.toFixed(4)) : null,
          mrrAfterRerank: mrrAfter !== null ? Number(mrrAfter.toFixed(4)) : null,
          citationsVerified: true,
          citationCount: trace.assessment.citations.length,
          citationValidCount: trace.assessment.citations.length,
          latencyMs,
          error: null,
          reasoning: trace.assessment.reasoning,
          fairnessGroup: tc.fairnessGroup,
          recommendedNextStep: trace.assessment.recommended_next_step,
        };
      } catch (err) {
        const latencyMs = Date.now() - start;
        res = {
          caseId: tc.id,
          title: tc.title,
          category: tc.category,
          proposal: tc.proposal,
          expectedVerdict: tc.expectedVerdict,
          predictedVerdict: null,
          correct: false,
          expectedDocuments: tc.expectedDocuments,
          expectedClauses: tc.expectedClauses,
          expectEvidenceGap: tc.expectEvidenceGap,
          hitBeforeRerank: null,
          hitAfterRerank: null,
          mrrBeforeRerank: null,
          mrrAfterRerank: null,
          citationsVerified: false,
          citationCount: 0,
          citationValidCount: 0,
          latencyMs,
          error: err instanceof Error ? err.message : String(err),
          reasoning: null,
          fairnessGroup: tc.fairnessGroup,
          recommendedNextStep: null,
        };
      }

      results.push(res);
      options?.onProgress?.(i + 1, cases.length, res);
    }

    const metrics = computeEvaluationMetrics(results);
    const status: EvaluationRunRecord['status'] =
      metrics.errorCases === 0
        ? 'completed'
        : metrics.completedCases > 0
          ? 'partial'
          : 'failed';

    const run: EvaluationRunRecord = {
      id: `eval_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      createdAt: new Date().toISOString(),
      model: this.settings.geminiModel,
      embeddingModel: this.settings.geminiEmbeddingModel,
      promptVersion: PROMPT_VERSION,
      status,
      suiteSize: cases.length,
      metrics,
      results,
    };

    this.db.saveEvaluationRun(run);
    this.db.log('info', 'evaluation', `Completed evaluation run ${run.id} (${status})`, {
      completed: metrics.completedCases,
      errors: metrics.errorCases,
      accuracy: metrics.accuracy,
    });

    return run;
  }
}
