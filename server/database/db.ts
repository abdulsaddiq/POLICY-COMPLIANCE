import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AssessmentRecord,
  DocumentOrigin,
  DocumentStatus,
  EvaluationCaseResult,
  EvaluationMetricsSummary,
  EvaluationRunRecord,
  PolicyChunk,
  PolicyDocument,
} from '../types';

export interface LogEntry {
  id: number;
  createdAt: string;
  level: 'info' | 'warn' | 'error';
  component: string;
  message: string;
  metadata: Record<string, unknown>;
}

export class PolicyDatabase {
  private db: DatabaseSync;

  constructor(dbPath: string) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        filename TEXT NOT NULL,
        original_name TEXT NOT NULL,
        title TEXT NOT NULL,
        origin TEXT NOT NULL CHECK (origin IN ('sample', 'uploaded')),
        sha256 TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        page_count INTEGER NOT NULL,
        extracted_page_count INTEGER NOT NULL,
        empty_pages_json TEXT NOT NULL,
        chunk_count INTEGER NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('indexed', 'partial', 'failed')),
        warnings_json TEXT NOT NULL,
        file_path TEXT NOT NULL,
        effective_date TEXT,
        category TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_documents_sha256 ON documents(sha256);

      CREATE TABLE IF NOT EXISTS chunks (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL,
        document_name TEXT NOT NULL,
        document_title TEXT NOT NULL,
        origin TEXT NOT NULL,
        page_number INTEGER NOT NULL,
        section_clause TEXT NOT NULL,
        heading TEXT NOT NULL,
        text TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        char_count INTEGER NOT NULL,
        token_estimate INTEGER NOT NULL,
        embedding_model TEXT NOT NULL,
        embedding_json TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_chunks_document_id ON chunks(document_id);
      CREATE INDEX IF NOT EXISTS idx_chunks_content_hash ON chunks(content_hash, embedding_model);

      CREATE TABLE IF NOT EXISTS assessments (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        proposal TEXT NOT NULL,
        verdict TEXT NOT NULL CHECK (verdict IN ('Compliant', 'Non-Compliant', 'Requires Approval')),
        reasoning TEXT NOT NULL,
        recommended_next_step TEXT NOT NULL,
        required_approver TEXT,
        missing_information_json TEXT NOT NULL,
        citations_json TEXT NOT NULL,
        evidence_snapshot_json TEXT NOT NULL,
        referenced_document_ids_json TEXT NOT NULL,
        outdated INTEGER NOT NULL DEFAULT 0,
        outdated_reason TEXT,
        model TEXT NOT NULL,
        embedding_model TEXT NOT NULL,
        prompt_version TEXT NOT NULL,
        latency_ms INTEGER NOT NULL,
        retrieval_latency_ms INTEGER NOT NULL,
        llm_latency_ms INTEGER NOT NULL,
        retry_count INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        sub_queries_json TEXT NOT NULL,
        is_formal_approval_gap INTEGER NOT NULL DEFAULT 0
      );

      CREATE INDEX IF NOT EXISTS idx_assessments_created_at ON assessments(created_at DESC);

      CREATE TABLE IF NOT EXISTS event_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL,
        level TEXT NOT NULL CHECK (level IN ('info', 'warn', 'error')),
        component TEXT NOT NULL,
        message TEXT NOT NULL,
        metadata_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS evaluation_runs (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        model TEXT NOT NULL,
        embedding_model TEXT NOT NULL,
        prompt_version TEXT NOT NULL,
        status TEXT NOT NULL,
        suite_size INTEGER NOT NULL,
        metrics_json TEXT NOT NULL,
        results_json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_eval_runs_created_at ON evaluation_runs(created_at DESC);

      CREATE TABLE IF NOT EXISTS embedding_cache (
        cache_key TEXT PRIMARY KEY,
        model TEXT NOT NULL,
        embedding_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);
  }

  close(): void {
    this.db.close();
  }

  log(level: 'info' | 'warn' | 'error', component: string, message: string, metadata: Record<string, unknown> = {}): void {
    const stmt = this.db.prepare(
      `INSERT INTO event_logs (created_at, level, component, message, metadata_json) VALUES (?, ?, ?, ?, ?)`
    );
    stmt.run(new Date().toISOString(), level, component, message.slice(0, 1000), JSON.stringify(metadata));
  }

  getRecentLogs(limit = 50): LogEntry[] {
    const stmt = this.db.prepare(
      `SELECT id, created_at, level, component, message, metadata_json FROM event_logs ORDER BY id DESC LIMIT ?`
    );
    const rows = stmt.all(limit) as Array<{
      id: number;
      created_at: string;
      level: 'info' | 'warn' | 'error';
      component: string;
      message: string;
      metadata_json: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      createdAt: r.created_at,
      level: r.level,
      component: r.component,
      message: r.message,
      metadata: safeJsonParse(r.metadata_json, {}),
    }));
  }

  // Embedding cache
  getCachedEmbedding(contentHash: string, model: string): number[] | null {
    const key = `${model}:${contentHash}`;
    const stmt = this.db.prepare(`SELECT embedding_json FROM embedding_cache WHERE cache_key = ?`);
    const row = stmt.get(key) as { embedding_json: string } | undefined;
    if (!row) return null;
    const parsed = safeJsonParse<number[] | null>(row.embedding_json, null);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  }

  setCachedEmbedding(contentHash: string, model: string, embedding: number[]): void {
    const key = `${model}:${contentHash}`;
    const stmt = this.db.prepare(
      `INSERT OR REPLACE INTO embedding_cache (cache_key, model, embedding_json, created_at) VALUES (?, ?, ?, ?)`
    );
    stmt.run(key, model, JSON.stringify(embedding), new Date().toISOString());
  }

  // Documents
  upsertDocument(doc: PolicyDocument): void {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO documents (
        id, filename, original_name, title, origin, sha256, size_bytes,
        page_count, extracted_page_count, empty_pages_json, chunk_count,
        status, warnings_json, file_path, effective_date, category,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      doc.id,
      doc.filename,
      doc.originalName,
      doc.title,
      doc.origin,
      doc.sha256,
      doc.sizeBytes,
      doc.pageCount,
      doc.extractedPageCount,
      JSON.stringify(doc.emptyPages),
      doc.chunkCount,
      doc.status,
      JSON.stringify(doc.warnings),
      doc.filePath,
      doc.effectiveDate,
      doc.category,
      doc.createdAt,
      doc.updatedAt
    );
  }

  listDocuments(): PolicyDocument[] {
    const stmt = this.db.prepare(`SELECT * FROM documents ORDER BY origin ASC, created_at DESC`);
    const rows = stmt.all() as Array<Record<string, unknown>>;
    return rows.map(rowToDocument);
  }

  getDocumentById(id: string): PolicyDocument | null {
    const stmt = this.db.prepare(`SELECT * FROM documents WHERE id = ?`);
    const row = stmt.get(id) as Record<string, unknown> | undefined;
    return row ? rowToDocument(row) : null;
  }

  getDocumentBySha256(sha256: string): PolicyDocument | null {
    const stmt = this.db.prepare(`SELECT * FROM documents WHERE sha256 = ? LIMIT 1`);
    const row = stmt.get(sha256) as Record<string, unknown> | undefined;
    return row ? rowToDocument(row) : null;
  }

  deleteDocument(id: string): void {
    const deleteChunks = this.db.prepare(`DELETE FROM chunks WHERE document_id = ?`);
    const deleteDoc = this.db.prepare(`DELETE FROM documents WHERE id = ?`);
    deleteChunks.run(id);
    deleteDoc.run(id);
  }

  // Chunks
  replaceDocumentChunks(documentId: string, chunks: PolicyChunk[]): void {
    const deleteStmt = this.db.prepare(`DELETE FROM chunks WHERE document_id = ?`);
    deleteStmt.run(documentId);

    const insertStmt = this.db.prepare(`
      INSERT INTO chunks (
        id, document_id, document_name, document_title, origin, page_number,
        section_clause, heading, text, content_hash, char_count, token_estimate,
        embedding_model, embedding_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const chunk of chunks) {
      insertStmt.run(
        chunk.id,
        chunk.documentId,
        chunk.documentName,
        chunk.documentTitle,
        chunk.origin,
        chunk.pageNumber,
        chunk.sectionClause,
        chunk.heading,
        chunk.text,
        chunk.contentHash,
        chunk.charCount,
        chunk.tokenEstimate,
        chunk.embeddingModel,
        chunk.embedding ? JSON.stringify(chunk.embedding) : null,
        chunk.createdAt
      );
    }
  }

  getAllChunks(includeEmbeddings = true): PolicyChunk[] {
    const cols = includeEmbeddings
      ? `*`
      : `id, document_id, document_name, document_title, origin, page_number, section_clause, heading, text, content_hash, char_count, token_estimate, embedding_model, NULL as embedding_json, created_at`;
    const stmt = this.db.prepare(`SELECT ${cols} FROM chunks ORDER BY document_name ASC, page_number ASC, id ASC`);
    const rows = stmt.all() as Array<Record<string, unknown>>;
    return rows.map((row) => rowToChunk(row, includeEmbeddings));
  }

  getChunksByDocumentId(documentId: string): PolicyChunk[] {
    const stmt = this.db.prepare(`SELECT * FROM chunks WHERE document_id = ? ORDER BY page_number ASC, id ASC`);
    const rows = stmt.all(documentId) as Array<Record<string, unknown>>;
    return rows.map((row) => rowToChunk(row, false));
  }

  countChunks(): number {
    const row = this.db.prepare(`SELECT COUNT(*) as cnt FROM chunks`).get() as { cnt: number };
    return row.cnt;
  }

  // Consistency check between documents table and chunks table
  checkConsistency(): {
    ok: boolean;
    documentCount: number;
    chunkCount: number;
    missingFiles: string[];
    orphanChunkCount: number;
    missingEmbeddingCount: number;
  } {
    const docs = this.listDocuments();
    const missingFiles = docs.filter((d) => !fs.existsSync(d.filePath)).map((d) => d.filename);
    const orphanRow = this.db
      .prepare(`SELECT COUNT(*) as cnt FROM chunks WHERE document_id NOT IN (SELECT id FROM documents)`)
      .get() as { cnt: number };
    const missingEmbedRow = this.db
      .prepare(`SELECT COUNT(*) as cnt FROM chunks WHERE embedding_json IS NULL`)
      .get() as { cnt: number };
    const chunkCount = this.countChunks();
    return {
      ok: missingFiles.length === 0 && orphanRow.cnt === 0 && missingEmbedRow.cnt === 0,
      documentCount: docs.length,
      chunkCount,
      missingFiles,
      orphanChunkCount: orphanRow.cnt,
      missingEmbeddingCount: missingEmbedRow.cnt,
    };
  }

  // Assessments
  saveAssessment(record: AssessmentRecord): void {
    const stmt = this.db.prepare(`
      INSERT INTO assessments (
        id, created_at, proposal, verdict, reasoning, recommended_next_step,
        required_approver, missing_information_json, citations_json,
        evidence_snapshot_json, referenced_document_ids_json, outdated,
        outdated_reason, model, embedding_model, prompt_version, latency_ms,
        retrieval_latency_ms, llm_latency_ms, retry_count, error_message,
        sub_queries_json, is_formal_approval_gap
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      record.id,
      record.createdAt,
      record.proposal,
      record.verdict,
      record.reasoning,
      record.recommendedNextStep,
      record.requiredApprover,
      JSON.stringify(record.missingInformation),
      JSON.stringify(record.citations),
      JSON.stringify(record.evidenceSnapshot),
      JSON.stringify(record.referencedDocumentIds),
      record.outdated ? 1 : 0,
      record.outdatedReason,
      record.model,
      record.embeddingModel,
      record.promptVersion,
      record.latencyMs,
      record.retrievalLatencyMs,
      record.llmLatencyMs,
      record.retryCount,
      record.errorMessage,
      JSON.stringify(record.subQueries),
      record.isFormalApprovalGap ? 1 : 0
    );
  }

  listAssessments(filters?: { search?: string; verdict?: string; outdated?: string }): AssessmentRecord[] {
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (filters?.verdict && ['Compliant', 'Non-Compliant', 'Requires Approval'].includes(filters.verdict)) {
      clauses.push('verdict = ?');
      params.push(filters.verdict);
    }
    if (filters?.outdated === 'true') {
      clauses.push('outdated = 1');
    } else if (filters?.outdated === 'false') {
      clauses.push('outdated = 0');
    }
    if (filters?.search && filters.search.trim()) {
      clauses.push('(proposal LIKE ? OR reasoning LIKE ? OR citations_json LIKE ?)');
      const like = `%${filters.search.trim()}%`;
      params.push(like, like, like);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const stmt = this.db.prepare(`SELECT * FROM assessments ${where} ORDER BY created_at DESC LIMIT 250`);
    const rows = stmt.all(...params) as Array<Record<string, unknown>>;
    return rows.map(rowToAssessment);
  }

  getAssessmentById(id: string): AssessmentRecord | null {
    const stmt = this.db.prepare(`SELECT * FROM assessments WHERE id = ?`);
    const row = stmt.get(id) as Record<string, unknown> | undefined;
    return row ? rowToAssessment(row) : null;
  }

  markAssessmentsOutdatedForDocument(documentId: string, reason: string): number {
    const rows = this.db
      .prepare(`SELECT id, referenced_document_ids_json FROM assessments WHERE outdated = 0`)
      .all() as Array<{ id: string; referenced_document_ids_json: string }>;
    const updateStmt = this.db.prepare(`UPDATE assessments SET outdated = 1, outdated_reason = ? WHERE id = ?`);
    let count = 0;
    for (const row of rows) {
      const refs = safeJsonParse<string[]>(row.referenced_document_ids_json, []);
      if (refs.includes(documentId)) {
        updateStmt.run(reason, row.id);
        count++;
      }
    }
    return count;
  }

  // Evaluation runs
  saveEvaluationRun(run: EvaluationRunRecord): void {
    const stmt = this.db.prepare(`
      INSERT INTO evaluation_runs (
        id, created_at, model, embedding_model, prompt_version, status, suite_size, metrics_json, results_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      run.id,
      run.createdAt,
      run.model,
      run.embeddingModel,
      run.promptVersion,
      run.status,
      run.suiteSize,
      JSON.stringify(run.metrics),
      JSON.stringify(run.results)
    );
  }

  getLatestEvaluationRun(): EvaluationRunRecord | null {
    const row = this.db
      .prepare(`SELECT * FROM evaluation_runs ORDER BY created_at DESC LIMIT 1`)
      .get() as Record<string, unknown> | undefined;
    return row ? rowToEvalRun(row) : null;
  }

  listEvaluationRuns(limit = 10): EvaluationRunRecord[] {
    const rows = this.db
      .prepare(`SELECT * FROM evaluation_runs ORDER BY created_at DESC LIMIT ?`)
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map(rowToEvalRun);
  }
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function rowToDocument(row: Record<string, unknown>): PolicyDocument {
  return {
    id: String(row.id),
    filename: String(row.filename),
    originalName: String(row.original_name),
    title: String(row.title),
    origin: String(row.origin) as DocumentOrigin,
    sha256: String(row.sha256),
    sizeBytes: Number(row.size_bytes),
    pageCount: Number(row.page_count),
    extractedPageCount: Number(row.extracted_page_count),
    emptyPages: safeJsonParse<number[]>(row.empty_pages_json, []),
    chunkCount: Number(row.chunk_count),
    status: String(row.status) as DocumentStatus,
    warnings: safeJsonParse<string[]>(row.warnings_json, []),
    filePath: String(row.file_path),
    effectiveDate: row.effective_date ? String(row.effective_date) : null,
    category: String(row.category),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function rowToChunk(row: Record<string, unknown>, includeEmbedding: boolean): PolicyChunk {
  return {
    id: String(row.id),
    documentId: String(row.document_id),
    documentName: String(row.document_name),
    documentTitle: String(row.document_title),
    origin: String(row.origin) as DocumentOrigin,
    pageNumber: Number(row.page_number),
    sectionClause: String(row.section_clause),
    heading: String(row.heading),
    text: String(row.text),
    contentHash: String(row.content_hash),
    charCount: Number(row.char_count),
    tokenEstimate: Number(row.token_estimate),
    embeddingModel: String(row.embedding_model),
    embedding: includeEmbedding && row.embedding_json ? safeJsonParse<number[]>(row.embedding_json, []) : undefined,
    createdAt: String(row.created_at),
  };
}

function rowToAssessment(row: Record<string, unknown>): AssessmentRecord {
  return {
    id: String(row.id),
    createdAt: String(row.created_at),
    proposal: String(row.proposal),
    verdict: String(row.verdict) as AssessmentRecord['verdict'],
    reasoning: String(row.reasoning),
    recommendedNextStep: String(row.recommended_next_step),
    requiredApprover: row.required_approver ? String(row.required_approver) : null,
    missingInformation: safeJsonParse<string[]>(row.missing_information_json, []),
    citations: safeJsonParse(row.citations_json, []),
    evidenceSnapshot: safeJsonParse(row.evidence_snapshot_json, []),
    referencedDocumentIds: safeJsonParse<string[]>(row.referenced_document_ids_json, []),
    outdated: Number(row.outdated) === 1,
    outdatedReason: row.outdated_reason ? String(row.outdated_reason) : null,
    model: String(row.model),
    embeddingModel: String(row.embedding_model),
    promptVersion: String(row.prompt_version),
    latencyMs: Number(row.latency_ms),
    retrievalLatencyMs: Number(row.retrieval_latency_ms),
    llmLatencyMs: Number(row.llm_latency_ms),
    retryCount: Number(row.retry_count),
    errorMessage: row.error_message ? String(row.error_message) : null,
    subQueries: safeJsonParse<string[]>(row.sub_queries_json, []),
    isFormalApprovalGap: Number(row.is_formal_approval_gap) === 1,
  };
}

function rowToEvalRun(row: Record<string, unknown>): EvaluationRunRecord {
  return {
    id: String(row.id),
    createdAt: String(row.created_at),
    model: String(row.model),
    embeddingModel: String(row.embedding_model),
    promptVersion: String(row.prompt_version),
    status: String(row.status) as EvaluationRunRecord['status'],
    suiteSize: Number(row.suite_size),
    metrics: safeJsonParse<EvaluationMetricsSummary>(row.metrics_json, {} as EvaluationMetricsSummary),
    results: safeJsonParse<EvaluationCaseResult[]>(row.results_json, []),
  };
}
