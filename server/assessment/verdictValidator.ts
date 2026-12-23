import { z } from 'zod';
import type { AssessmentOutput, EvidenceSnapshotItem } from '../types';

const CitationSchema = z.object({
  document: z.string().min(1),
  page: z.number().int().positive(),
  clause: z.string().min(1),
  exact_quote: z.string().min(8),
  chunk_id: z.string().min(1),
});

export const AssessmentOutputSchema = z.object({
  verdict: z.enum(['Compliant', 'Non-Compliant', 'Requires Approval']),
  reasoning: z.string().min(10).max(2000),
  citations: z.array(CitationSchema).max(12),
  recommended_next_step: z.string().min(5).max(800),
  required_approver: z.string().nullable().optional().transform((v) => (v && v.trim() && v.toLowerCase() !== 'none' && v.toLowerCase() !== 'null' ? v.trim() : null)),
  missing_information: z.array(z.string()).max(10).default([]),
});

export interface ValidationOutcome {
  valid: boolean;
  data?: AssessmentOutput;
  errors: string[];
  notes: string[];
}

function normalizeForQuoteMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractJsonString(rawText: string): string {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch) return fencedMatch[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export function validateAssessmentOutput(
  rawText: string,
  suppliedEvidence: EvidenceSnapshotItem[]
): ValidationOutcome {
  const errors: string[] = [];
  const notes: string[] = [];

  if (!rawText || !rawText.trim()) {
    return { valid: false, errors: ['Model returned an empty response.'], notes };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(extractJsonString(rawText));
  } catch (err) {
    return {
      valid: false,
      errors: [`Invalid JSON syntax: ${err instanceof Error ? err.message : String(err)}`],
      notes,
    };
  }

  const schemaResult = AssessmentOutputSchema.safeParse(parsedJson);
  if (!schemaResult.success) {
    for (const issue of schemaResult.error.issues) {
      errors.push(`Schema error at "${issue.path.join('.')}": ${issue.message}`);
    }
    return { valid: false, errors, notes };
  }

  const data = schemaResult.data as AssessmentOutput;
  const evidenceById = new Map<string, EvidenceSnapshotItem>();
  for (const item of suppliedEvidence) {
    evidenceById.set(item.chunk_id, item);
  }

  // Verify every citation was actually supplied and matches metadata + exact quote text
  for (let i = 0; i < data.citations.length; i++) {
    const cit = data.citations[i];
    const source = evidenceById.get(cit.chunk_id);
    if (!source) {
      errors.push(`Citation #${i + 1} references chunk_id "${cit.chunk_id}" which was NOT supplied in retrieved evidence.`);
      continue;
    }

    if (cit.document !== source.document) {
      errors.push(
        `Citation #${i + 1} document mismatch: got "${cit.document}", expected "${source.document}" for chunk "${cit.chunk_id}".`
      );
    }

    if (cit.page !== source.page) {
      errors.push(
        `Citation #${i + 1} page mismatch: got page ${cit.page}, expected page ${source.page} for chunk "${cit.chunk_id}".`
      );
    }

    const normQuote = normalizeForQuoteMatch(cit.exact_quote);
    const normSource = normalizeForQuoteMatch(source.text);
    if (!normSource.includes(normQuote)) {
      errors.push(
        `Citation #${i + 1} exact_quote does not occur verbatim in chunk "${cit.chunk_id}" (${source.document} p.${source.page}).`
      );
    }
  }

  // Reject unsupported Compliant or Non-Compliant outcomes with zero citations
  if ((data.verdict === 'Compliant' || data.verdict === 'Non-Compliant') && data.citations.length === 0) {
    errors.push(
      `Verdict "${data.verdict}" requires at least one verified policy citation. Use "Requires Approval" with an explanation of the policy gap when no evidence supports the verdict.`
    );
  }

  // Check when no evidence was retrieved at all
  if (suppliedEvidence.length === 0 && data.verdict !== 'Requires Approval') {
    errors.push(
      `No policy evidence was retrieved, so verdict must be "Requires Approval" (not "${data.verdict}") with citations: [].`
    );
  }

  // Check formal approver grounding warning (soft note, never silently invents approver)
  if (data.required_approver && suppliedEvidence.length > 0) {
    const combinedEvidence = suppliedEvidence.map((e) => e.text.toLowerCase()).join(' ');
    const approverWords = data.required_approver
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 3);
    const grounded = approverWords.some((w) => combinedEvidence.includes(w));
    if (!grounded) {
      notes.push(`Approver "${data.required_approver}" was not matched directly in cited text; double-check policy owner.`);
    }
  }

  if (errors.length === 0) {
    notes.push(`All ${data.citations.length} citation(s) verified against supplied PDF chunks and page provenance.`);
  }

  return {
    valid: errors.length === 0,
    data: errors.length === 0 ? data : undefined,
    errors,
    notes,
  };
}
