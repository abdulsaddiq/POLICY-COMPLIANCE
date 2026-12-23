import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { AppSettings } from '../config/settings';
import { resolveSafeChildPath, resolveSafeUploadPath, resolveUserUploadDir, sanitizeFilename } from '../config/settings';
import type { PolicyDatabase } from '../database/db';
import type { DocumentOrigin, PolicyDocument } from '../types';
import { extractPdfFromBuffer, extractPdfFromFile } from './pdfLoader';
import { chunkPolicyPages } from './chunker';
import type { GeminiEmbedder } from './embedder';
import { DEFAULT_USER_SAMPLE_FILENAMES } from './samplePolicies';

export interface IngestOutcome {
  status: 'indexed' | 'partial' | 'skipped_duplicate' | 'skipped_unchanged' | 'failed';
  document?: PolicyDocument;
  filename: string;
  message: string;
  warnings: string[];
  error?: string;
}

function inferCategory(filename: string, title: string): string {
  const text = `${filename} ${title}`.toLowerCase();
  if (/travel|flight|hotel|airfare/.test(text)) return 'Travel';
  if (/expense|meal|reimburse|per diem/.test(text)) return 'Expenses';
  if (/procure|vendor|purchase|software|saas/.test(text)) return 'Procurement';
  if (/security|data|privacy|cyber|usb|ai tool|password/.test(text)) return 'Data Security';
  if (/remote|hybrid|wfh|telework|work from/.test(text)) return 'Remote Work';
  if (/leave|pto|parental|sabbatical|sick/.test(text)) return 'Leave & PTO';
  if (/hire|hiring|recruit|referral|interview|job/.test(text)) return 'Jobs & Hiring';
  if (/intern|apprentice|stipend|co-op/.test(text)) return 'Internships';
  if (/moonlight|freelanc|side project|consult|outside work/.test(text)) return 'Outside Work';
  if (/conduct|harassment|ethics|respect/.test(text)) return 'Code of Conduct';
  if (/learning|career|upskill|certif|tuition/.test(text)) return 'Career & Learning';
  if (/attendance|condonation|on-duty/.test(text)) return 'College Attendance';
  if (/exam|plagiarism|academic integrity|syllabus/.test(text)) return 'Exams & Integrity';
  if (/hostel|dorm|curfew|warden|room/.test(text)) return 'Hostel & Campus';
  if (/scholarship|financial aid|fee refund|merit/.test(text)) return 'Scholarships';
  if (/club|fest|campus event|venue|student affair/.test(text)) return 'Campus Events';
  return 'General Policy';
}

function deriveDisplayTitle(filename: string, extractedTitle: string): string {
  const cleanFile = filename
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
  if (extractedTitle && extractedTitle.length > 4 && !/untitled|document|microsoft word/i.test(extractedTitle)) {
    return extractedTitle;
  }
  return cleanFile;
}

export class PolicyIndexer {
  constructor(
    private settings: AppSettings,
    private db: PolicyDatabase,
    private embedder: GeminiEmbedder
  ) {}

  async ingestBuffer(params: {
    buffer: Buffer;
    originalName: string;
    origin: DocumentOrigin;
    forceReindex?: boolean;
    categoryOverride?: string;
    userId?: string | null;
  }): Promise<IngestOutcome> {
    const safeName = sanitizeFilename(params.originalName);
    const ownerKey = params.userId ?? null;
    const targetDir =
      params.origin === 'sample'
        ? this.settings.samplesDir
        : ownerKey
          ? resolveUserUploadDir(this.settings.uploadsDir, ownerKey)
          : this.settings.uploadsDir;

    try {
      const extracted = await extractPdfFromBuffer(params.buffer, safeName, this.settings.maxUploadBytes);

      // Check duplicate SHA-256 hash strictly within this user's own library (or master templates if null)
      const existingByHash = this.db.getDocumentBySha256(extracted.sha256, ownerKey);
      if (existingByHash && !params.forceReindex) {
        this.db.log('info', 'indexer', `Skipped duplicate PDF ${safeName}`, {
          existingDocumentId: existingByHash.id,
          userId: ownerKey,
          sha256: extracted.sha256.slice(0, 12),
        });
        return {
          status: 'skipped_duplicate',
          document: existingByHash,
          filename: safeName,
          message: `Duplicate content detected. Identical file is already indexed as "${existingByHash.filename}".`,
          warnings: [],
        };
      }

      const documentId =
        existingByHash?.id ??
        `doc_${crypto
          .createHash('sha256')
          .update(`${ownerKey ?? 'template'}:${params.origin}:${safeName}`)
          .digest('hex')
          .slice(0, 12)}`;
      const finalFilename = existingByHash
        ? existingByHash.filename
        : params.origin === 'sample'
          ? safeName
          : this.ensureUniqueFilename(targetDir, safeName, documentId);
      const filePath =
        existingByHash && params.origin === 'sample'
          ? existingByHash.filePath
          : resolveSafeChildPath(targetDir, finalFilename);

      // Never overwrite shared master sample PDFs when a user re-indexes their own copy
      if (!(params.origin === 'sample' && ownerKey !== null && fs.existsSync(filePath))) {
        fs.writeFileSync(filePath, params.buffer);
      }

      const title = deriveDisplayTitle(finalFilename, extracted.title);
      const category = params.categoryOverride || inferCategory(finalFilename, title);

      const chunks = chunkPolicyPages({
        documentId,
        documentName: finalFilename,
        documentTitle: title,
        origin: params.origin,
        pages: extracted.pages,
        options: {
          maxChars: this.settings.chunkMaxChars,
          overlapChars: this.settings.chunkOverlapChars,
          embeddingModel: this.settings.geminiEmbeddingModel,
        },
      });

      if (chunks.length === 0) {
        throw new Error('Document produced zero indexable text chunks after extraction.');
      }

      // Generate & cache embeddings in batches
      const embeddings = await this.embedder.embedTexts(
        chunks.map((c) => `${c.documentTitle} | ${c.sectionClause} | ${c.heading}\n${c.text}`),
        chunks.map((c) => c.contentHash)
      );
      for (let i = 0; i < chunks.length; i++) {
        chunks[i].embedding = embeddings[i];
      }

      const now = new Date().toISOString();
      const docStatus = extracted.emptyPages.length > 0 ? 'partial' : 'indexed';

      const doc: PolicyDocument = {
        id: documentId,
        filename: finalFilename,
        originalName: path.basename(params.originalName),
        title,
        origin: params.origin,
        sha256: extracted.sha256,
        sizeBytes: extracted.sizeBytes,
        pageCount: extracted.pageCount,
        extractedPageCount: extracted.extractedPageCount,
        emptyPages: extracted.emptyPages,
        chunkCount: chunks.length,
        status: docStatus,
        warnings: extracted.warnings,
        filePath,
        effectiveDate: extracted.effectiveDate,
        category,
        createdAt: existingByHash?.createdAt ?? now,
        updatedAt: now,
        userId: params.userId !== undefined ? params.userId : (existingByHash?.userId ?? null),
      };

      this.db.upsertDocument(doc);
      this.db.replaceDocumentChunks(doc.id, chunks);

      if (existingByHash && params.forceReindex) {
        const outdatedCount = this.db.markAssessmentsOutdatedForDocument(
          doc.id,
          `Referenced policy "${doc.filename}" was re-indexed on ${now.slice(0, 10)}.`,
          doc.userId
        );
        this.db.log('info', 'indexer', `Re-indexed ${doc.filename}`, {
          chunks: chunks.length,
          outdatedAssessments: outdatedCount,
        });
      } else {
        this.db.log('info', 'indexer', `Indexed ${doc.filename} (${docStatus})`, {
          pages: doc.pageCount,
          extractedPages: doc.extractedPageCount,
          emptyPages: doc.emptyPages,
          chunks: chunks.length,
          origin: params.origin,
        });
      }

      return {
        status: docStatus,
        document: doc,
        filename: finalFilename,
        message:
          docStatus === 'partial'
            ? `Partially indexed "${finalFilename}": ${doc.extractedPageCount}/${doc.pageCount} pages extracted (${chunks.length} chunks).`
            : `Indexed "${finalFilename}": ${doc.pageCount} page(s), ${chunks.length} chunk(s).`,
        warnings: extracted.warnings,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.db.log('error', 'indexer', `Failed to ingest ${safeName}: ${msg}`);
      return {
        status: 'failed',
        filename: safeName,
        message: `Failed to ingest "${safeName}": ${msg}`,
        warnings: [],
        error: msg,
      };
    }
  }

  async reindexDocument(documentId: string): Promise<IngestOutcome> {
    const doc = this.db.getDocumentById(documentId);
    if (!doc) {
      return {
        status: 'failed',
        filename: documentId,
        message: 'Document not found.',
        warnings: [],
        error: 'Document not found.',
      };
    }
    if (!fs.existsSync(doc.filePath)) {
      return {
        status: 'failed',
        filename: doc.filename,
        message: `Underlying PDF file missing on disk for "${doc.filename}".`,
        warnings: [],
        error: 'Missing PDF file on disk.',
      };
    }

    const buffer = fs.readFileSync(doc.filePath);
    return this.ingestBuffer({
      buffer,
      originalName: doc.filename,
      origin: doc.origin,
      forceReindex: true,
      categoryOverride: doc.category,
      userId: doc.userId ?? null,
    });
  }

  async ingestFileIfChanged(filePath: string, origin: DocumentOrigin, categoryOverride?: string): Promise<IngestOutcome> {
    const filename = path.basename(filePath);
    if (!fs.existsSync(filePath)) {
      return { status: 'failed', filename, message: 'File does not exist.', warnings: [], error: 'Missing file' };
    }
    const buffer = fs.readFileSync(filePath);
    const extracted = await extractPdfFromBuffer(buffer, filename, this.settings.maxUploadBytes);
    const existing = this.db.getDocumentBySha256(extracted.sha256, null);
    if (existing) {
      const chunks = this.db.getChunksByDocumentId(existing.id);
      if (chunks.length > 0 && fs.existsSync(existing.filePath)) {
        return {
          status: 'skipped_unchanged',
          document: existing,
          filename: existing.filename,
          message: `Skipped unchanged policy "${existing.filename}".`,
          warnings: existing.warnings,
        };
      }
    }
    return this.ingestBuffer({
      buffer,
      originalName: filename,
      origin,
      forceReindex: Boolean(existing),
      categoryOverride,
      userId: null,
    });
  }

  ensureUserDefaultSamples(userId: string, forceMissing = false): { clonedCount: number; totalTemplatesFound: number } {
    return this.db.cloneSampleDocumentsForUser(userId, DEFAULT_USER_SAMPLE_FILENAMES, {
      markSeeded: true,
      forceMissing,
    });
  }

  deleteDocument(documentId: string): { deleted: boolean; filename?: string; outdatedCount: number; error?: string } {
    const doc = this.db.getDocumentById(documentId);
    if (!doc) {
      return { deleted: false, outdatedCount: 0, error: 'Document not found.' };
    }

    const now = new Date().toISOString().slice(0, 10);
    const outdatedCount = this.db.markAssessmentsOutdatedForDocument(
      doc.id,
      `Referenced policy "${doc.filename}" was deleted on ${now}. Historical snapshot preserved.`,
      doc.userId
    );

    // Only remove uploaded PDFs from disk — never unlink shared read-only sample PDFs
    if (doc.origin === 'uploaded') {
      try {
        const safePath = resolveSafeUploadPath(this.settings.uploadsDir, doc.filePath);
        if (fs.existsSync(safePath)) {
          fs.unlinkSync(safePath);
        }
      } catch (err) {
        this.db.log('warn', 'indexer', `Could not unlink PDF file for ${doc.filename}`, {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    this.db.deleteDocument(doc.id);
    this.db.log('info', 'indexer', `Deleted policy ${doc.filename}`, {
      outdatedAssessments: outdatedCount,
      userId: doc.userId ?? null,
    });

    return { deleted: true, filename: doc.filename, outdatedCount };
  }

  async inspectExistingFile(filePath: string) {
    return extractPdfFromFile(filePath, path.basename(filePath), this.settings.maxUploadBytes);
  }

  private ensureUniqueFilename(dir: string, safeName: string, docId: string): string {
    const candidate = resolveSafeChildPath(dir, safeName);
    if (!fs.existsSync(candidate)) return safeName;
    const base = safeName.replace(/\.pdf$/i, '');
    return `${base}_${docId.slice(-6)}.pdf`;
  }
}
