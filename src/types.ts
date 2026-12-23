export type Verdict = 'Compliant' | 'Non-Compliant' | 'Requires Approval';

export type PageId =
  | 'compliance_check'
  | 'policy_library'
  | 'history'
  | 'rag_pipeline'
  | 'documentation'
  | 'evaluation';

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

export interface AuthResponse {
  user: AuthUser;
  token?: string;
}

export interface AuthMeResponse {
  user: AuthUser | null;
  hasUsers: boolean;
}

export type OtpChannel = 'email' | 'phone';

export interface OtpChallengeResponse {
  ok: boolean;
  challengeId?: string;
  channel?: OtpChannel;
  maskedDestination?: string;
  deliveryMode: 'sent' | 'preview';
  previewCode?: string;
  expiresInSeconds?: number;
  resendAfterSeconds?: number;
  message?: string;
}

export interface SignupOtpRequestPayload {
  fullName: string;
  email?: string;
  phone?: string;
  password: string;
  channel?: OtpChannel;
}

export interface SignupPayload {
  fullName: string;
  email?: string;
  phone?: string;
  organization?: string;
  password: string;
  rememberMe?: boolean;
  otpChallengeId: string;
  otpCode: string;
  verificationChannel?: OtpChannel;
}

export interface ForgotPasswordRequestPayload {
  identifier: string;
}

export interface ForgotPasswordVerifyPayload {
  challengeId: string;
  code: string;
}

export interface ForgotPasswordVerifyResponse {
  ok: boolean;
  resetToken: string;
  expiresInSeconds: number;
}

export interface ForgotPasswordResetPayload {
  resetToken: string;
  newPassword: string;
}

export interface LoginPayload {
  identifier: string;
  password: string;
  rememberMe?: boolean;
}

export interface UpdateProfilePayload {
  fullName: string;
  email?: string;
  phone?: string;
  organization?: string;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export interface PolicyDocument {
  id: string;
  filename: string;
  originalName: string;
  title: string;
  origin: 'sample' | 'uploaded';
  sha256: string;
  sizeBytes: number;
  pageCount: number;
  extractedPageCount: number;
  emptyPages: number[];
  chunkCount: number;
  status: 'indexed' | 'partial' | 'failed';
  warnings: string[];
  effectiveDate: string | null;
  category: string;
  createdAt: string;
  updatedAt: string;
}

export interface PolicyTextSection {
  chunkId: string;
  sectionClause: string;
  heading: string;
  text: string;
}

export interface PolicyTextPage {
  pageNumber: number;
  sections: PolicyTextSection[];
}

export interface PolicyTextResponse {
  document: PolicyDocument;
  pages: PolicyTextPage[];
}

export interface ConsistencyReport {
  ok: boolean;
  documentCount: number;
  chunkCount: number;
  missingFiles: string[];
  orphanChunkCount: number;
  missingEmbeddingCount: number;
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
}

export interface ExampleProposal {
  label: string;
  targetVerdict: Verdict;
  proposal: string;
}

export interface OverviewResponse {
  policyCount: number;
  samplePolicyCount: number;
  uploadedPolicyCount: number;
  chunkCount: number;
  assessmentCount: number;
  outdatedCount: number;
  consistency: ConsistencyReport;
  isSeeding: boolean;
  sampleSeedStatus: {
    total: number;
    newlyIndexed: number;
    skipped: number;
    failed: number;
    errors: string[];
  };
  config: {
    aiProvider: string;
    geminiConfigured: boolean;
    geminiModel: string;
    geminiEmbeddingModel: string;
    thinkingLevel: string;
    promptVersion: string;
    ragTopK: number;
    ragFinalK: number;
    ragMinRelevanceScore: number;
    chunkMaxChars: number;
    chunkOverlapChars: number;
    maxUploadBytes: number;
  };
  configWarnings: string[];
  examples: ExampleProposal[];
  latestEvaluation: {
    id: string;
    createdAt: string;
    status: string;
    suiteSize: number;
    metrics: EvaluationMetricsSummary;
  } | null;
}

export interface IngestOutcome {
  status: 'indexed' | 'partial' | 'skipped_duplicate' | 'skipped_unchanged' | 'failed';
  document?: PolicyDocument;
  filename: string;
  message: string;
  warnings: string[];
  error?: string;
}

export interface EvaluationCase {
  id: string;
  title: string;
  split: string;
  category: string;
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
  category: string;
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
