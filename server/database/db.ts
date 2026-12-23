import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AssessmentRecord,
  AuthUserRecord,
  DocumentOrigin,
  DocumentStatus,
  EvaluationCaseResult,
  EvaluationMetricsSummary,
  EvaluationRunRecord,
  OtpChallengeRecord,
  PolicyChunk,
  PolicyDocument,
  UserRole,
  UserScope,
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

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        email TEXT UNIQUE,
        phone TEXT UNIQUE,
        phone_suffix TEXT,
        role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
        organization TEXT,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_login_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_users_phone_suffix ON users(phone_suffix);

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        token_hash TEXT UNIQUE NOT NULL,
        user_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        user_agent TEXT,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

      CREATE TABLE IF NOT EXISTS otp_challenges (
        id TEXT PRIMARY KEY,
        purpose TEXT NOT NULL CHECK (purpose IN ('signup', 'password_reset')),
        channel TEXT NOT NULL CHECK (channel IN ('email', 'phone')),
        destination TEXT NOT NULL,
        user_id TEXT,
        code_hash TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 5,
        expires_at TEXT NOT NULL,
        verified_at TEXT,
        reset_token_hash TEXT UNIQUE,
        reset_expires_at TEXT,
        consumed_at TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_otp_lookup ON otp_challenges(purpose, destination, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_otp_expires ON otp_challenges(expires_at);
    `);

    // Safe additive migrations preserving every existing policy & assessment row
    this.ensureColumn('documents', 'user_id', 'TEXT');
    this.ensureColumn('assessments', 'user_id', 'TEXT');
    this.ensureColumn('users', 'samples_seeded_at', 'TEXT');
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_documents_user_id ON documents(user_id);`);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_assessments_user_id ON assessments(user_id);`);
  }

  private ensureColumn(table: 'documents' | 'assessments' | 'users', column: string, definition: string): void {
    const allowedTables: Record<string, true> = { documents: true, assessments: true, users: true };
    if (!allowedTables[table]) return;
    const cols = this.db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === column)) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }

  hasUserSamplesBeenSeeded(userId: string): boolean {
    const row = this.db
      .prepare(`SELECT samples_seeded_at FROM users WHERE id = ? LIMIT 1`)
      .get(userId) as { samples_seeded_at: string | null } | undefined;
    return Boolean(row?.samples_seeded_at);
  }

  markUserSamplesSeeded(userId: string): void {
    this.db
      .prepare(`UPDATE users SET samples_seeded_at = ? WHERE id = ?`)
      .run(new Date().toISOString(), userId);
  }

  /**
   * Assigns legacy unowned assessments (user_id IS NULL) to the earliest admin account
   * once so strict per-user WHERE user_id = ? queries preserve pre-auth history.
   */
  migrateLegacyAssessmentsToFirstAdmin(): number {
    const admin = this.db
      .prepare(`SELECT id FROM users WHERE role = 'admin' ORDER BY created_at ASC LIMIT 1`)
      .get() as { id: string } | undefined;
    if (!admin) return 0;
    const res = this.db
      .prepare(`UPDATE assessments SET user_id = ? WHERE user_id IS NULL`)
      .run(admin.id);
    return Number(res.changes || 0);
  }

  /**
   * Clones master template sample policies (origin='sample' AND user_id IS NULL)
   * and their pre-computed chunks/embeddings into an individual user's private library.
   * Zero Gemini API calls — runs in milliseconds and guarantees complete user isolation.
   */
  cloneSampleDocumentsForUser(
    userId: string,
    filenames: string[],
    options?: { markSeeded?: boolean; forceMissing?: boolean }
  ): { clonedCount: number; totalTemplatesFound: number } {
    if (!userId || filenames.length === 0) {
      return { clonedCount: 0, totalTemplatesFound: 0 };
    }

    const markSeeded = options?.markSeeded !== false;
    const forceMissing = Boolean(options?.forceMissing);

    if (!forceMissing && this.hasUserSamplesBeenSeeded(userId)) {
      return { clonedCount: 0, totalTemplatesFound: filenames.length };
    }

    const placeholders = filenames.map(() => '?').join(', ');
    const templates = this.db
      .prepare(
        `SELECT * FROM documents WHERE origin = 'sample' AND user_id IS NULL AND filename IN (${placeholders})`
      )
      .all(...filenames) as Array<Record<string, unknown>>;

    if (templates.length === 0) {
      return { clonedCount: 0, totalTemplatesFound: 0 };
    }

    const insertDoc = this.db.prepare(`
      INSERT OR IGNORE INTO documents (
        id, filename, original_name, title, origin, sha256, size_bytes,
        page_count, extracted_page_count, empty_pages_json, chunk_count,
        status, warnings_json, file_path, effective_date, category,
        created_at, updated_at, user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertChunk = this.db.prepare(`
      INSERT OR IGNORE INTO chunks (
        id, document_id, document_name, document_title, origin, page_number,
        section_clause, heading, text, content_hash, char_count, token_estimate,
        embedding_model, embedding_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const selectChunks = this.db.prepare(`SELECT * FROM chunks WHERE document_id = ?`);
    const existingByHash = this.db.prepare(
      `SELECT id FROM documents WHERE user_id = ? AND sha256 = ? LIMIT 1`
    );

    const now = new Date().toISOString();
    let clonedCount = 0;

    this.db.exec('BEGIN');
    try {
      for (const tpl of templates) {
        const templateId = String(tpl.id);
        const sha256 = String(tpl.sha256);
        const filename = String(tpl.filename);
        const already = existingByHash.get(userId, sha256) as { id: string } | undefined;
        if (already) continue;

        const templateChunks = selectChunks.all(templateId) as Array<Record<string, unknown>>;
        if (templateChunks.length === 0) continue;

        const userDocId = `doc_${crypto
          .createHash('sha256')
          .update(`${userId}:sample:${filename}`)
          .digest('hex')
          .slice(0, 12)}`;

        insertDoc.run(
          userDocId,
          filename,
          String(tpl.original_name),
          String(tpl.title),
          'sample',
          sha256,
          Number(tpl.size_bytes),
          Number(tpl.page_count),
          Number(tpl.extracted_page_count),
          String(tpl.empty_pages_json),
          templateChunks.length,
          String(tpl.status),
          String(tpl.warnings_json),
          String(tpl.file_path),
          tpl.effective_date ? String(tpl.effective_date) : null,
          String(tpl.category),
          now,
          now,
          userId
        );

        for (let i = 0; i < templateChunks.length; i++) {
          const ch = templateChunks[i];
          const userChunkId = `${userDocId}_p${Number(ch.page_number)}_c${i}`;
          insertChunk.run(
            userChunkId,
            userDocId,
            String(ch.document_name),
            String(ch.document_title),
            'sample',
            Number(ch.page_number),
            String(ch.section_clause),
            String(ch.heading),
            String(ch.text),
            String(ch.content_hash),
            Number(ch.char_count),
            Number(ch.token_estimate),
            String(ch.embedding_model),
            ch.embedding_json ? String(ch.embedding_json) : null,
            now
          );
        }

        clonedCount++;
      }

      if (markSeeded && templates.length >= filenames.length) {
        this.db
          .prepare(`UPDATE users SET samples_seeded_at = ? WHERE id = ?`)
          .run(now, userId);
      }

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return { clonedCount, totalTemplatesFound: templates.length };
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

  // Users & Sessions
  countUsers(): number {
    const row = this.db.prepare(`SELECT COUNT(*) as cnt FROM users`).get() as { cnt: number };
    return row.cnt;
  }

  createUser(params: {
    id: string;
    fullName: string;
    email: string | null;
    phone: string | null;
    phoneSuffix: string | null;
    role: UserRole;
    organization: string | null;
    passwordHash: string;
  }): AuthUserRecord {
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO users (
          id, full_name, email, phone, phone_suffix, role, organization,
          password_hash, created_at, updated_at, last_login_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        params.id,
        params.fullName,
        params.email,
        params.phone,
        params.phoneSuffix,
        params.role,
        params.organization,
        params.passwordHash,
        now,
        now,
        now
      );
    const created = this.getUserById(params.id);
    if (!created) throw new Error('Failed to retrieve created user.');
    return created;
  }

  getUserById(id: string): AuthUserRecord | null {
    const row = this.db.prepare(`SELECT * FROM users WHERE id = ?`).get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? rowToUser(row) : null;
  }

  getUserByEmail(email: string): AuthUserRecord | null {
    const row = this.db.prepare(`SELECT * FROM users WHERE lower(email) = lower(?) LIMIT 1`).get(email) as
      | Record<string, unknown>
      | undefined;
    return row ? rowToUser(row) : null;
  }

  getUserByPhone(normalizedPhone: string, phoneSuffix?: string): AuthUserRecord | null {
    const exact = this.db
      .prepare(`SELECT * FROM users WHERE phone = ? LIMIT 1`)
      .get(normalizedPhone) as Record<string, unknown> | undefined;
    if (exact) return rowToUser(exact);
    if (phoneSuffix && phoneSuffix.length >= 10) {
      const bySuffix = this.db
        .prepare(`SELECT * FROM users WHERE phone_suffix = ? LIMIT 2`)
        .all(phoneSuffix) as Array<Record<string, unknown>>;
      if (bySuffix.length === 1) return rowToUser(bySuffix[0]);
    }
    return null;
  }

  updateUserLastLogin(userId: string): void {
    this.db
      .prepare(`UPDATE users SET last_login_at = ? WHERE id = ?`)
      .run(new Date().toISOString(), userId);
  }

  updateUserProfile(
    userId: string,
    updates: {
      fullName: string;
      email: string | null;
      phone: string | null;
      phoneSuffix: string | null;
      organization: string | null;
    }
  ): AuthUserRecord | null {
    const now = new Date().toISOString();
    this.db
      .prepare(`
        UPDATE users
        SET full_name = ?, email = ?, phone = ?, phone_suffix = ?, organization = ?, updated_at = ?
        WHERE id = ?
      `)
      .run(
        updates.fullName,
        updates.email,
        updates.phone,
        updates.phoneSuffix,
        updates.organization,
        now,
        userId
      );
    return this.getUserById(userId);
  }

  updateUserPassword(userId: string, passwordHash: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`)
      .run(passwordHash, now, userId);
  }

  createSession(params: {
    id: string;
    tokenHash: string;
    userId: string;
    expiresAt: string;
    userAgent: string | null;
  }): void {
    this.db
      .prepare(`
        INSERT INTO sessions (id, token_hash, user_id, created_at, expires_at, user_agent)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(
        params.id,
        params.tokenHash,
        params.userId,
        new Date().toISOString(),
        params.expiresAt,
        params.userAgent ? params.userAgent.slice(0, 300) : null
      );
  }

  getSessionWithUser(tokenHash: string): { sessionId: string; user: AuthUserRecord } | null {
    const row = this.db
      .prepare(`
        SELECT s.id as session_id, s.expires_at, u.*
        FROM sessions s
        INNER JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?
        LIMIT 1
      `)
      .get(tokenHash) as Record<string, unknown> | undefined;
    if (!row) return null;
    const expiresAt = String(row.expires_at);
    if (Number.isNaN(Date.parse(expiresAt)) || Date.parse(expiresAt) <= Date.now()) {
      this.db.prepare(`DELETE FROM sessions WHERE id = ?`).run(String(row.session_id));
      return null;
    }
    return {
      sessionId: String(row.session_id),
      user: rowToUser(row),
    };
  }

  deleteSessionByTokenHash(tokenHash: string): void {
    this.db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
  }

  deleteOtherUserSessions(userId: string, keepSessionId: string): void {
    this.db
      .prepare(`DELETE FROM sessions WHERE user_id = ? AND id != ?`)
      .run(userId, keepSessionId);
  }

  deleteAllUserSessions(userId: string): void {
    this.db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(userId);
  }

  deleteExpiredSessions(): void {
    this.db
      .prepare(`DELETE FROM sessions WHERE expires_at <= ?`)
      .run(new Date().toISOString());
  }

  // OTP challenges (signup verification & password reset)
  invalidateActiveOtpChallenges(purpose: 'signup' | 'password_reset', destination: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE otp_challenges SET consumed_at = ? WHERE purpose = ? AND lower(destination) = lower(?) AND consumed_at IS NULL`
      )
      .run(now, purpose, destination);
  }

  createOtpChallenge(params: {
    id: string;
    purpose: 'signup' | 'password_reset';
    channel: 'email' | 'phone';
    destination: string;
    userId: string | null;
    codeHash: string;
    maxAttempts: number;
    expiresAt: string;
  }): OtpChallengeRecord {
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO otp_challenges (
          id, purpose, channel, destination, user_id, code_hash,
          attempts, max_attempts, expires_at, verified_at, reset_token_hash,
          reset_expires_at, consumed_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, NULL, NULL, NULL, NULL, ?)
      `)
      .run(
        params.id,
        params.purpose,
        params.channel,
        params.destination,
        params.userId,
        params.codeHash,
        params.maxAttempts,
        params.expiresAt,
        now
      );
    const row = this.getOtpChallengeById(params.id);
    if (!row) throw new Error('Failed to create OTP challenge.');
    return row;
  }

  getOtpChallengeById(id: string): OtpChallengeRecord | null {
    const row = this.db.prepare(`SELECT * FROM otp_challenges WHERE id = ? LIMIT 1`).get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? rowToOtpChallenge(row) : null;
  }

  getLatestOtpChallenge(purpose: 'signup' | 'password_reset', destination: string): OtpChallengeRecord | null {
    const row = this.db
      .prepare(
        `SELECT * FROM otp_challenges WHERE purpose = ? AND lower(destination) = lower(?) ORDER BY created_at DESC LIMIT 1`
      )
      .get(purpose, destination) as Record<string, unknown> | undefined;
    return row ? rowToOtpChallenge(row) : null;
  }

  incrementOtpAttempts(id: string): number {
    this.db
      .prepare(`UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?`)
      .run(id);
    const row = this.db.prepare(`SELECT attempts FROM otp_challenges WHERE id = ? LIMIT 1`).get(id) as
      | { attempts: number }
      | undefined;
    return row ? Number(row.attempts) : 0;
  }

  markOtpVerifiedWithResetToken(id: string, resetTokenHash: string, resetExpiresAt: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE otp_challenges SET verified_at = ?, reset_token_hash = ?, reset_expires_at = ? WHERE id = ? AND consumed_at IS NULL`
      )
      .run(now, resetTokenHash, resetExpiresAt, id);
  }

  getOtpChallengeByResetTokenHash(resetTokenHash: string): OtpChallengeRecord | null {
    const row = this.db
      .prepare(`SELECT * FROM otp_challenges WHERE reset_token_hash = ? LIMIT 1`)
      .get(resetTokenHash) as Record<string, unknown> | undefined;
    return row ? rowToOtpChallenge(row) : null;
  }

  consumeOtpChallenge(id: string): boolean {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(`UPDATE otp_challenges SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL`)
      .run(now, id);
    return Number(res.changes || 0) === 1;
  }

  deleteExpiredOtpChallenges(): void {
    const cutoff = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    this.db
      .prepare(`DELETE FROM otp_challenges WHERE expires_at <= ? OR (consumed_at IS NOT NULL AND consumed_at <= ?)`)
      .run(cutoff, cutoff);
  }

  listUsers(): AuthUserRecord[] {
    const rows = this.db
      .prepare(`SELECT * FROM users ORDER BY created_at ASC`)
      .all() as Array<Record<string, unknown>>;
    return rows.map(rowToUser);
  }

  // Documents
  upsertDocument(doc: PolicyDocument): void {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO documents (
        id, filename, original_name, title, origin, sha256, size_bytes,
        page_count, extracted_page_count, empty_pages_json, chunk_count,
        status, warnings_json, file_path, effective_date, category,
        created_at, updated_at, user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
      doc.updatedAt,
      doc.userId ?? null
    );
  }

  listDocuments(scope?: UserScope): PolicyDocument[] {
    if (!scope) {
      // Unscoped calls are strictly for internal master template management (user_id IS NULL)
      const stmt = this.db.prepare(
        `SELECT * FROM documents WHERE user_id IS NULL ORDER BY origin ASC, created_at DESC`
      );
      const rows = stmt.all() as Array<Record<string, unknown>>;
      return rows.map(rowToDocument);
    }
    // Every user sees strictly their own independent library (their 10 samples + their uploads)
    const stmt = this.db.prepare(
      `SELECT * FROM documents WHERE user_id = ? ORDER BY origin DESC, created_at DESC`
    );
    const rows = stmt.all(scope.userId) as Array<Record<string, unknown>>;
    return rows.map(rowToDocument);
  }

  getDocumentById(id: string): PolicyDocument | null {
    const stmt = this.db.prepare(`SELECT * FROM documents WHERE id = ?`);
    const row = stmt.get(id) as Record<string, unknown> | undefined;
    return row ? rowToDocument(row) : null;
  }

  getDocumentBySha256(sha256: string, userId?: string | null): PolicyDocument | null {
    if (userId) {
      const stmt = this.db.prepare(`SELECT * FROM documents WHERE sha256 = ? AND user_id = ? LIMIT 1`);
      const row = stmt.get(sha256, userId) as Record<string, unknown> | undefined;
      return row ? rowToDocument(row) : null;
    }
    const stmt = this.db.prepare(`SELECT * FROM documents WHERE sha256 = ? AND user_id IS NULL LIMIT 1`);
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

  getAllChunks(includeEmbeddings = true, scope?: UserScope): PolicyChunk[] {
    const cols = includeEmbeddings
      ? `c.*`
      : `c.id, c.document_id, c.document_name, c.document_title, c.origin, c.page_number, c.section_clause, c.heading, c.text, c.content_hash, c.char_count, c.token_estimate, c.embedding_model, NULL as embedding_json, c.created_at`;
    if (scope) {
      const stmt = this.db.prepare(
        `SELECT ${cols} FROM chunks c INNER JOIN documents d ON d.id = c.document_id WHERE d.user_id = ? ORDER BY c.document_name ASC, c.page_number ASC, c.id ASC`
      );
      const rows = stmt.all(scope.userId) as Array<Record<string, unknown>>;
      return rows.map((row) => rowToChunk(row, includeEmbeddings));
    }
    const stmt = this.db.prepare(
      `SELECT ${cols} FROM chunks c INNER JOIN documents d ON d.id = c.document_id WHERE d.user_id IS NULL ORDER BY c.document_name ASC, c.page_number ASC, c.id ASC`
    );
    const rows = stmt.all() as Array<Record<string, unknown>>;
    return rows.map((row) => rowToChunk(row, includeEmbeddings));
  }

  getChunksByDocumentId(documentId: string): PolicyChunk[] {
    const stmt = this.db.prepare(`SELECT * FROM chunks WHERE document_id = ? ORDER BY page_number ASC, id ASC`);
    const rows = stmt.all(documentId) as Array<Record<string, unknown>>;
    return rows.map((row) => rowToChunk(row, false));
  }

  countChunks(scope?: UserScope): number {
    if (scope) {
      const row = this.db
        .prepare(
          `SELECT COUNT(*) as cnt FROM chunks c INNER JOIN documents d ON d.id = c.document_id WHERE d.user_id = ?`
        )
        .get(scope.userId) as { cnt: number };
      return row.cnt;
    }
    const row = this.db.prepare(`SELECT COUNT(*) as cnt FROM chunks`).get() as { cnt: number };
    return row.cnt;
  }

  // Consistency check scoped per user (or master templates if unscoped)
  checkConsistency(scope?: UserScope): {
    ok: boolean;
    documentCount: number;
    chunkCount: number;
    missingFiles: string[];
    orphanChunkCount: number;
    missingEmbeddingCount: number;
  } {
    const docs = this.listDocuments(scope);
    const missingFiles = docs.filter((d) => !fs.existsSync(d.filePath)).map((d) => d.filename);
    const orphanRow = this.db
      .prepare(`SELECT COUNT(*) as cnt FROM chunks WHERE document_id NOT IN (SELECT id FROM documents)`)
      .get() as { cnt: number };
    const missingEmbedRow = scope
      ? (this.db
          .prepare(
            `SELECT COUNT(*) as cnt FROM chunks c INNER JOIN documents d ON d.id = c.document_id WHERE d.user_id = ? AND c.embedding_json IS NULL`
          )
          .get(scope.userId) as { cnt: number })
      : (this.db
          .prepare(`SELECT COUNT(*) as cnt FROM chunks WHERE embedding_json IS NULL`)
          .get() as { cnt: number });
    const chunkCount = this.countChunks(scope);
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
        sub_queries_json, is_formal_approval_gap, user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
      record.isFormalApprovalGap ? 1 : 0,
      record.userId ?? null
    );
  }

  listAssessments(
    filters?: { search?: string; verdict?: string; outdated?: string },
    scope?: UserScope
  ): AssessmentRecord[] {
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (scope) {
      clauses.push('user_id = ?');
      params.push(scope.userId);
    }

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

  getAssessmentById(id: string, scope?: UserScope): AssessmentRecord | null {
    const stmt = this.db.prepare(`SELECT * FROM assessments WHERE id = ?`);
    const row = stmt.get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    const record = rowToAssessment(row);
    if (scope && record.userId !== scope.userId) {
      return null;
    }
    return record;
  }

  markAssessmentsOutdatedForDocument(documentId: string, reason: string, userId?: string | null): number {
    const rows = userId
      ? (this.db
          .prepare(`SELECT id, referenced_document_ids_json FROM assessments WHERE outdated = 0 AND user_id = ?`)
          .all(userId) as Array<{ id: string; referenced_document_ids_json: string }>)
      : (this.db
          .prepare(`SELECT id, referenced_document_ids_json FROM assessments WHERE outdated = 0`)
          .all() as Array<{ id: string; referenced_document_ids_json: string }>);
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
    userId: row.user_id ? String(row.user_id) : null,
  };
}

function rowToUser(row: Record<string, unknown>): AuthUserRecord {
  return {
    id: String(row.id),
    fullName: String(row.full_name),
    email: row.email ? String(row.email) : null,
    phone: row.phone ? String(row.phone) : null,
    organization: row.organization ? String(row.organization) : null,
    role: String(row.role) === 'admin' ? 'admin' : 'member',
    passwordHash: String(row.password_hash),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    lastLoginAt: row.last_login_at ? String(row.last_login_at) : null,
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
    userId: row.user_id ? String(row.user_id) : null,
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

function rowToOtpChallenge(row: Record<string, unknown>): OtpChallengeRecord {
  return {
    id: String(row.id),
    purpose: String(row.purpose) as OtpChallengeRecord['purpose'],
    channel: String(row.channel) as OtpChallengeRecord['channel'],
    destination: String(row.destination),
    userId: row.user_id ? String(row.user_id) : null,
    codeHash: String(row.code_hash),
    attempts: Number(row.attempts),
    maxAttempts: Number(row.max_attempts),
    expiresAt: String(row.expires_at),
    verifiedAt: row.verified_at ? String(row.verified_at) : null,
    resetTokenHash: row.reset_token_hash ? String(row.reset_token_hash) : null,
    resetExpiresAt: row.reset_expires_at ? String(row.reset_expires_at) : null,
    consumedAt: row.consumed_at ? String(row.consumed_at) : null,
    createdAt: String(row.created_at),
  };
}
