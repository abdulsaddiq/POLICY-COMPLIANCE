export type Verdict = 'Compliant' | 'Non-Compliant' | 'Requires Approval';

export type DocumentOrigin = 'sample' | 'uploaded';

export type DocumentStatus = 'indexed' | 'partial' | 'failed';

export interface PolicyDocument {
  id: string;
  filename: string;
  originalName: string;
  title: string;
  origin: DocumentOrigin;
  sha256: string;
  sizeBytes: number;
  pageCount: number;
  extractedPageCount: number;
  emptyPages: number[];
  chunkCount: number;
  status: DocumentStatus;
  warnings: string[];
  filePath: string;
  effectiveDate: string | null;
  category: string;
  createdAt: string;
  updatedAt: string;
  userId?: string | null;
}

export type UserRole = 'admin' | 'member';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  organization: string | null;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface AuthUserRecord extends AuthUser {
  passwordHash: string;
}

export interface UserScope {
  userId: string;
  isAdmin: boolean;
}

export interface OtpChallengeRecord {
  id: string;
  purpose: 'signup' | 'password_reset';
  channel: 'email' | 'phone';
  destination: string;
  userId: string | null;
  codeHash: string;
  attempts: number;
  maxAttempts: number;
  expiresAt: string;
  verifiedAt: string | null;
  resetTokenHash: string | null;
  resetExpiresAt: string | null;
  consumedAt: string | null;
  createdAt: string;
}

export interface PolicyChunk {
  id: string;
  documentId: string;
  documentName: string;
  documentTitle: string;
  origin: DocumentOrigin;
  pageNumber: number; // 1-based PDF page
  sectionClause: string;
  heading: string;
  text: string;
  contentHash: string;
  charCount: number;
  tokenEstimate: number;
  embeddingModel: string;
  embedding?: number[];
  createdAt: string;
}

export interface Citation {
  document: string;
  page: number;
  clause: string;
  exact_quote: string;
  chunk_id: string;
}

export interface AssessmentOutput {
  verdict: Verdict;
  reasoning: string;
  citations: Citation[];
  recommended_next_step: string;
  required_approver: string | null;
  missing_information: string[];
}

export interface RetrievedCandidate {
  chunkId: string;
  documentId: string;
  documentName: string;
  documentTitle: string;
  pageNumber: number;
  sectionClause: string;
  heading: string;
  text: string;
  subQuery: string;
  denseScore: number;
  bm25Score: number;
  initialRank: number;
  rerankerScore: number;
  rerankRank: number;
  selected: boolean;
  selectionReason: string;
  featureBreakdown: {
    cosine: number;
    bm25: number;
    numericMatch: number;
    phraseMatch: number;
    clauseBonus: number;
    negationBonus: number;
  };
}

export interface EvidenceSnapshotItem {
  chunk_id: string;
  document: string;
  document_id: string;
  page: number;
  clause: string;
  heading: string;
  text: string;
  exact_quote?: string;
  reranker_score: number;
  initial_rank: number;
  rerank_rank: number;
  selection_reason: string;
}

export interface AssessmentRecord {
  id: string;
  createdAt: string;
  proposal: string;
  verdict: Verdict;
  reasoning: string;
  recommendedNextStep: string;
  requiredApprover: string | null;
  missingInformation: string[];
  citations: Citation[];
  evidenceSnapshot: EvidenceSnapshotItem[];
  referencedDocumentIds: string[];
  outdated: boolean;
  outdatedReason: string | null;
  model: string;
  embeddingModel: string;
  promptVersion: string;
  latencyMs: number;
  retrievalLatencyMs: number;
  llmLatencyMs: number;
  retryCount: number;
  errorMessage: string | null;
  subQueries: string[];
  isFormalApprovalGap: boolean;
  userId?: string | null;
}

export interface PipelineTrace {
  proposal: string;
  subQueries: string[];
  embeddingModel: string;
  embeddingDimensions: number;
  retrievalConfig: {
    topK: number;
    finalK: number;
    minRelevanceScore: number;
  };
  candidates: RetrievedCandidate[];
  selectedEvidence: EvidenceSnapshotItem[];
  promptVersion: string;
  assessment: AssessmentOutput;
  validationNotes: string[];
  timings: {
    validationMs: number;
    embeddingMs: number;
    retrievalMs: number;
    rerankingMs: number;
    llmMs: number;
    totalMs: number;
  };
  retryCount: number;
  savedAssessmentId: string;
}

export type EvalCategory =
  | 'normal'
  | 'boundary'
  | 'ambiguous'
  | 'multi_action'
  | 'conflict'
  | 'adversarial'
  | 'fairness'
  | 'evidence_gap';

export interface EvaluationCase {
  id: string;
  title: string;
  split: 'evaluation' | 'development';
  category: EvalCategory;
  proposal: string;
  expectedVerdict: Verdict;
  expectedDocuments: string[];
  expectedClauses: string[];
  expectEvidenceGap: boolean;
  fairnessGroup?: string;
  rationale: string;
}

export interface EvaluationCaseResult {
  caseId: string;
  title: string;
  category: EvalCategory;
  proposal: string;
  expectedVerdict: Verdict;
  predictedVerdict: Verdict | null;
  correct: boolean;
  expectedDocuments: string[];
  expectedClauses: string[];
  expectEvidenceGap: boolean;
  hitBeforeRerank: boolean | null;
  hitAfterRerank: boolean | null;
  mrrBeforeRerank: number | null;
  mrrAfterRerank: number | null;
  citationsVerified: boolean;
  citationCount: number;
  citationValidCount: number;
  latencyMs: number;
  error: string | null;
  reasoning: string | null;
  fairnessGroup?: string;
  recommendedNextStep: string | null;
}

export interface ClassMetrics {
  precision: number;
  recall: number;
  f1: number;
  support: number;
  predictedCount: number;
  truePositives: number;
}

export interface EvaluationMetricsSummary {
  totalCases: number;
  completedCases: number;
  errorCases: number;
  skippedCases: number;
  accuracy: number;
  correctCount: number;
  perClass: Record<Verdict, ClassMetrics>;
  confusionMatrix: Record<Verdict, Record<Verdict, number>>;
  retrievalDenominator: number;
  hitRateBeforeRerank: number;
  hitRateAfterRerank: number;
  mrrBeforeRerank: number;
  mrrAfterRerank: number;
  citationDenominator: number;
  citationCorrectness: number;
  meanLatencyMs: number;
  p95LatencyMs: number;
  fairnessPairsTested: number;
  fairnessPairsConsistent: number;
}

export interface EvaluationRunRecord {
  id: string;
  createdAt: string;
  model: string;
  embeddingModel: string;
  promptVersion: string;
  status: 'completed' | 'partial' | 'failed';
  suiteSize: number;
  metrics: EvaluationMetricsSummary;
  results: EvaluationCaseResult[];
}
