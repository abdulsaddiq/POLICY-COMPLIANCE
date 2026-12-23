import { GoogleGenAI } from '@google/genai';
import crypto from 'node:crypto';
import type { AppSettings } from '../config/settings';
import type { PolicyDatabase } from '../database/db';
import type { PolicyRetriever } from '../retrieval/retriever';
import type { AssessmentOutput, AssessmentRecord, PipelineTrace } from '../types';
import { decomposeProposalIntoQueries, validateProposalInput } from './inputValidator';
import {
  ASSESSMENT_JSON_SCHEMA,
  buildAssessmentUserPrompt,
  COMPLIANCE_SYSTEM_INSTRUCTION,
  PROMPT_VERSION,
} from './prompts';
import { validateAssessmentOutput } from './verdictValidator';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class ComplianceEngine {
  private ai: GoogleGenAI | null = null;

  constructor(
    private settings: AppSettings,
    private db: PolicyDatabase,
    private retriever: PolicyRetriever
  ) {
    if (settings.geminiApiKey) {
      this.ai = new GoogleGenAI({
        apiKey: settings.geminiApiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
    }
  }

  private ensureClient(): GoogleGenAI {
    if (!this.ai) {
      const apiKey = process.env.GEMINI_API_KEY || this.settings.geminiApiKey;
      if (!apiKey) {
        throw new Error('GEMINI_API_KEY is not configured. Add it in Settings > Secrets to run live assessments.');
      }
      this.ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
    }
    return this.ai;
  }

  async assessProposal(rawProposal: string, options?: { persist?: boolean; userId?: string | null }): Promise<PipelineTrace> {
    const totalStart = Date.now();
    const persist = options?.persist !== false;

    // 1. Validate proposal input
    const validationStart = Date.now();
    const validation = validateProposalInput(rawProposal);
    if (!validation.valid) {
      throw Object.assign(new Error(validation.error || 'Invalid proposal input.'), { statusCode: 400 });
    }
    const proposal = validation.normalizedProposal;
    const subQueries = decomposeProposalIntoQueries(proposal);
    const validationMs = Date.now() - validationStart;

    // 2. Ensure indexed policies exist for this user (operational error if empty — never emit a fake verdict)
    const scope = options?.userId ? { userId: options.userId, isAdmin: false } : undefined;
    const docs = this.db.listDocuments(scope);
    if (docs.length === 0 || this.db.countChunks(scope) === 0) {
      throw Object.assign(
        new Error('No indexed policies found in the knowledge base. Upload at least one policy PDF in Policy Library before running a check.'),
        { statusCode: 409 }
      );
    }

    // 3. Retrieve & rerank evidence strictly from this user's own library
    const retrieval = await this.retriever.retrieveAndRerank(proposal, subQueries, scope);

    // 4. Call Gemini with strict JSON schema + verify citations (retry once on validation failure)
    const llmStart = Date.now();
    let retryCount = 0;
    let validationFeedback: string | undefined;
    let finalOutput: AssessmentOutput | null = null;
    let validationNotes: string[] = [];
    let lastValidationErrors: string[] = [];

    for (let attempt = 0; attempt < 2; attempt++) {
      const promptText = buildAssessmentUserPrompt({
        proposal,
        subQueries,
        evidence: retrieval.selectedEvidence,
        validationFeedback,
      });

      const rawText = await this.callGeminiWithRetry(promptText);
      const check = validateAssessmentOutput(rawText, retrieval.selectedEvidence);

      if (check.valid && check.data) {
        finalOutput = check.data;
        validationNotes = check.notes;
        break;
      }

      lastValidationErrors = check.errors;
      if (attempt === 0) {
        retryCount = 1;
        validationFeedback = check.errors.join(' | ');
        this.db.log('warn', 'assessment', 'Validation failed on first Gemini response; retrying once', {
          errors: check.errors,
        });
      }
    }

    const llmMs = Date.now() - llmStart;
    const totalMs = Date.now() - totalStart;

    if (!finalOutput) {
      const errMsg = `Assessment failed citation/schema validation after retry: ${lastValidationErrors.join('; ')}`;
      this.db.log('error', 'assessment', errMsg, { proposalLength: proposal.length, retryCount });
      throw Object.assign(new Error(errMsg), { statusCode: 502 });
    }

    // Attach matched quotes into evidence snapshot items for quick display
    const quoteByChunkId = new Map<string, string>();
    for (const cit of finalOutput.citations) {
      if (!quoteByChunkId.has(cit.chunk_id)) {
        quoteByChunkId.set(cit.chunk_id, cit.exact_quote);
      }
    }
    const enrichedSnapshot = retrieval.selectedEvidence.map((item) => ({
      ...item,
      exact_quote: quoteByChunkId.get(item.chunk_id),
    }));

    const referencedDocumentIds = Array.from(
      new Set(
        finalOutput.citations
          .map((c) => retrieval.selectedEvidence.find((e) => e.chunk_id === c.chunk_id)?.document_id)
          .filter((id): id is string => Boolean(id))
      )
    );

    const isFormalApprovalGap =
      finalOutput.verdict === 'Requires Approval' &&
      Boolean(finalOutput.required_approver) &&
      finalOutput.missing_information.length === 0;

    const savedAssessmentId = `asmt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    if (persist) {
      const record: AssessmentRecord = {
        id: savedAssessmentId,
        createdAt: new Date().toISOString(),
        proposal,
        verdict: finalOutput.verdict,
        reasoning: finalOutput.reasoning,
        recommendedNextStep: finalOutput.recommended_next_step,
        requiredApprover: finalOutput.required_approver,
        missingInformation: finalOutput.missing_information,
        citations: finalOutput.citations,
        evidenceSnapshot: enrichedSnapshot,
        referencedDocumentIds,
        outdated: false,
        outdatedReason: null,
        model: this.settings.geminiModel,
        embeddingModel: this.settings.geminiEmbeddingModel,
        promptVersion: PROMPT_VERSION,
        latencyMs: totalMs,
        retrievalLatencyMs: retrieval.embeddingMs + retrieval.retrievalMs + retrieval.rerankingMs,
        llmLatencyMs: llmMs,
        retryCount,
        errorMessage: null,
        subQueries,
        isFormalApprovalGap,
        userId: options?.userId ?? null,
      };
      this.db.saveAssessment(record);
      this.db.log('info', 'assessment', `Completed assessment ${savedAssessmentId}: ${finalOutput.verdict}`, {
        model: this.settings.geminiModel,
        citations: finalOutput.citations.length,
        latencyMs: totalMs,
        retryCount,
      });
    }

    return {
      proposal,
      subQueries,
      embeddingModel: this.settings.geminiEmbeddingModel,
      embeddingDimensions: retrieval.embeddingDimensions,
      retrievalConfig: {
        topK: this.settings.ragTopK,
        finalK: this.settings.ragFinalK,
        minRelevanceScore: this.settings.ragMinRelevanceScore,
      },
      candidates: retrieval.candidates,
      selectedEvidence: enrichedSnapshot,
      promptVersion: PROMPT_VERSION,
      assessment: finalOutput,
      validationNotes,
      timings: {
        validationMs,
        embeddingMs: retrieval.embeddingMs,
        retrievalMs: retrieval.retrievalMs,
        rerankingMs: retrieval.rerankingMs,
        llmMs,
        totalMs,
      },
      retryCount,
      savedAssessmentId,
    };
  }

  private async callGeminiWithRetry(promptText: string): Promise<string> {
    const client = this.ensureClient();
    const maxRetries = this.settings.geminiMaxRetries;
    let lastError: unknown;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const interaction = await Promise.race([
          client.interactions.create({
            model: this.settings.geminiModel,
            system_instruction: COMPLIANCE_SYSTEM_INSTRUCTION,
            input: promptText,
            generation_config: {
              thinking_level: this.settings.geminiThinkingLevel,
              seed: 42,
            },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: ASSESSMENT_JSON_SCHEMA as unknown as Record<string, unknown>,
            },
            store: false,
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Gemini assessment request timed out.')), this.settings.geminiTimeoutMs)
          ),
        ]);

        const text = interaction.output_text;
        if (!text || !text.trim()) {
          throw new Error('Gemini returned empty output_text.');
        }
        return text;
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        const transient = /429|503|500|timeout|network|ECONNRESET|temporarily|rate/i.test(msg);
        if (!transient || attempt === maxRetries) {
          throw Object.assign(new Error(`Gemini API error: ${sanitizeErrorMessage(msg)}`), {
            statusCode: /429/i.test(msg) ? 429 : /401|403|API_KEY_INVALID/i.test(msg) ? 503 : 502,
          });
        }
        await sleep(600 * Math.pow(2, attempt));
      }
    }

    throw Object.assign(
      new Error(`Gemini API failed: ${sanitizeErrorMessage(lastError instanceof Error ? lastError.message : String(lastError))}`),
      { statusCode: 502 }
    );
  }
}

export function sanitizeErrorMessage(msg: string): string {
  return msg
    .replace(/AIza[0-9A-Za-z_\-]{20,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer [REDACTED]')
    .slice(0, 400);
}
