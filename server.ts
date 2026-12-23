import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { ensureStorageDirs, loadSettings, resolveSafeChildPath, sanitizeFilename, validateStartupConfig } from './server/config/settings';
import { PolicyDatabase } from './server/database/db';
import { GeminiEmbedder } from './server/ingestion/embedder';
import { PolicyIndexer } from './server/ingestion/indexer';
import { ensureSamplePolicyFiles } from './server/ingestion/samplePolicies';
import { PolicyRetriever } from './server/retrieval/retriever';
import { ComplianceEngine, sanitizeErrorMessage } from './server/assessment/engine';
import { PROMPT_VERSION } from './server/assessment/prompts';
import { EVALUATION_SUITE, EXAMPLE_PROPOSALS } from './server/evaluation/testCases';
import { EvaluationRunner } from './server/evaluation/runner';

function csvCell(value: unknown): string {
  const raw = String(value ?? '');
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

async function bootstrap() {
  const settings = loadSettings();
  ensureStorageDirs(settings);
  const configWarnings = validateStartupConfig(settings);

  const db = new PolicyDatabase(settings.dbPath);
  const embedder = new GeminiEmbedder(settings, db);
  const indexer = new PolicyIndexer(settings, db, embedder);
  const retriever = new PolicyRetriever(settings, db, embedder);
  const engine = new ComplianceEngine(settings, db, retriever);
  const evalRunner = new EvaluationRunner(settings, db, engine);

  for (const w of configWarnings) {
    db.log('warn', 'config', w);
  }

  // Idempotently generate and index the 5 sample policies on startup
  let sampleSeedStatus = { total: 0, newlyIndexed: 0, skipped: 0, failed: 0, errors: [] as string[] };
  let isSeeding = false;

  async function seedSamplesIfNeeded(forceIfEmpty = false) {
    if (isSeeding) return sampleSeedStatus;
    isSeeding = true;
    try {
      const files = await ensureSamplePolicyFiles(settings.samplesDir);
      const existingDocs = db.listDocuments();
      if (!forceIfEmpty && existingDocs.length > 0) {
        // Only ingest any sample file that isn't already indexed by SHA/name
        let newlyIndexed = 0;
        let skipped = 0;
        let failed = 0;
        const errors: string[] = [];
        for (const f of files) {
          const outcome = await indexer.ingestFileIfChanged(f.path, 'sample', f.category);
          if (outcome.status === 'indexed' || outcome.status === 'partial') newlyIndexed++;
          else if (outcome.status === 'skipped_unchanged' || outcome.status === 'skipped_duplicate') skipped++;
          else {
            failed++;
            if (outcome.error) errors.push(outcome.error);
          }
        }
        sampleSeedStatus = { total: files.length, newlyIndexed, skipped, failed, errors };
        return sampleSeedStatus;
      }

      let newlyIndexed = 0;
      let skipped = 0;
      let failed = 0;
      const errors: string[] = [];
      for (const f of files) {
        const outcome = await indexer.ingestFileIfChanged(f.path, 'sample', f.category);
        if (outcome.status === 'indexed' || outcome.status === 'partial') newlyIndexed++;
        else if (outcome.status === 'skipped_unchanged' || outcome.status === 'skipped_duplicate') skipped++;
        else {
          failed++;
          if (outcome.error) errors.push(outcome.error);
        }
      }
      sampleSeedStatus = { total: files.length, newlyIndexed, skipped, failed, errors };
      return sampleSeedStatus;
    } finally {
      isSeeding = false;
    }
  }

  // Kick off sample policy indexing asynchronously so the server binds port 3000 fast
  void seedSamplesIfNeeded(false).catch((err) => {
    db.log('error', 'startup', `Sample policy seeding failed: ${err instanceof Error ? err.message : String(err)}`);
  });

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: settings.maxUploadBytes, files: 12 },
  });

  // Overview & config metadata (NO secrets ever returned)
  app.get('/api/overview', (_req: Request, res: Response) => {
    const docs = db.listDocuments();
    const assessments = db.listAssessments();
    const latestEval = db.getLatestEvaluationRun();
    const consistency = db.checkConsistency();
    res.json({
      policyCount: docs.length,
      samplePolicyCount: docs.filter((d) => d.origin === 'sample').length,
      uploadedPolicyCount: docs.filter((d) => d.origin === 'uploaded').length,
      chunkCount: consistency.chunkCount,
      assessmentCount: assessments.length,
      outdatedCount: assessments.filter((a) => a.outdated).length,
      consistency,
      isSeeding,
      sampleSeedStatus,
      config: {
        aiProvider: settings.aiProvider,
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY || settings.geminiApiKey),
        geminiModel: settings.geminiModel,
        geminiEmbeddingModel: settings.geminiEmbeddingModel,
        thinkingLevel: settings.geminiThinkingLevel,
        promptVersion: PROMPT_VERSION,
        ragTopK: settings.ragTopK,
        ragFinalK: settings.ragFinalK,
        ragMinRelevanceScore: settings.ragMinRelevanceScore,
        chunkMaxChars: settings.chunkMaxChars,
        chunkOverlapChars: settings.chunkOverlapChars,
        maxUploadBytes: settings.maxUploadBytes,
      },
      configWarnings,
      examples: EXAMPLE_PROPOSALS,
      latestEvaluation: latestEval
        ? {
            id: latestEval.id,
            createdAt: latestEval.createdAt,
            status: latestEval.status,
            suiteSize: latestEval.suiteSize,
            metrics: latestEval.metrics,
          }
        : null,
    });
  });

  // Policies
  app.get('/api/policies', (_req: Request, res: Response) => {
    res.json({
      documents: db.listDocuments(),
      consistency: db.checkConsistency(),
      isSeeding,
    });
  });

  // Stream actual policy PDF safely (inline by default, attachment if ?download=1)
  app.get('/api/policies/:id/file', (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const doc = db.getDocumentById(id);
    if (!doc) {
      res.status(404).json({ error: 'Policy not found.' });
      return;
    }

    const allowedBase = doc.origin === 'sample' ? settings.samplesDir : settings.uploadsDir;
    let safePath: string;
    try {
      safePath = resolveSafeChildPath(allowedBase, path.basename(doc.filePath));
    } catch {
      res.status(400).json({ error: 'Invalid policy file path.' });
      return;
    }

    if (!fs.existsSync(safePath)) {
      res.status(404).json({ error: 'Policy PDF file is missing on disk.' });
      return;
    }

    const download = req.query.download === '1' || req.query.download === 'true';
    const downloadName = sanitizeFilename(doc.filename);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${download ? 'attachment' : 'inline'}; filename="${downloadName}"`
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.sendFile(safePath);
  });

  // Read-only structured text preview grouped by page for universal mobile/iframe reading
  app.get('/api/policies/:id/text', (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const doc = db.getDocumentById(id);
    if (!doc) {
      res.status(404).json({ error: 'Policy not found.' });
      return;
    }

    const chunks = db.getChunksByDocumentId(doc.id);
    const pagesMap = new Map<
      number,
      Array<{ chunkId: string; sectionClause: string; heading: string; text: string }>
    >();
    for (const c of chunks) {
      const bucket = pagesMap.get(c.pageNumber) ?? [];
      bucket.push({
        chunkId: c.id,
        sectionClause: c.sectionClause,
        heading: c.heading,
        text: c.text,
      });
      pagesMap.set(c.pageNumber, bucket);
    }

    const pages = Array.from(pagesMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([pageNumber, sections]) => ({ pageNumber, sections }));

    res.json({
      document: doc,
      pages,
    });
  });

  app.post('/api/policies/upload', upload.array('files', 12), async (req: Request, res: Response) => {
    const files = (req.files as Express.Multer.File[]) ?? [];
    if (files.length === 0) {
      res.status(400).json({ error: 'Select at least one PDF file to upload.' });
      return;
    }

    const outcomes = [];
    for (const file of files) {
      const outcome = await indexer.ingestBuffer({
        buffer: file.buffer,
        originalName: file.originalname,
        origin: 'uploaded',
      });
      outcomes.push(outcome);
    }

    const hasSuccess = outcomes.some((o) => o.status === 'indexed' || o.status === 'partial');
    res.status(hasSuccess ? 200 : outcomes.every((o) => o.status === 'skipped_duplicate') ? 200 : 400).json({
      outcomes,
      documents: db.listDocuments(),
      consistency: db.checkConsistency(),
    });
  });

  app.post('/api/policies/seed-samples', async (_req: Request, res: Response) => {
    try {
      const status = await seedSamplesIfNeeded(true);
      res.json({
        status,
        documents: db.listDocuments(),
        consistency: db.checkConsistency(),
      });
    } catch (err) {
      res.status(500).json({ error: sanitizeErrorMessage(err instanceof Error ? err.message : String(err)) });
    }
  });

  app.post('/api/policies/:id/reindex', async (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const outcome = await indexer.reindexDocument(id);
    if (outcome.status === 'failed') {
      res.status(400).json({ error: outcome.message, outcome });
      return;
    }
    res.json({
      outcome,
      documents: db.listDocuments(),
      consistency: db.checkConsistency(),
    });
  });

  app.delete('/api/policies/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const result = indexer.deleteDocument(id);
    if (!result.deleted) {
      res.status(404).json({ error: result.error || 'Policy not found.' });
      return;
    }
    res.json({
      deleted: true,
      filename: result.filename,
      outdatedCount: result.outdatedCount,
      documents: db.listDocuments(),
      consistency: db.checkConsistency(),
    });
  });

  // Compliance check (persists snapshot in SQLite)
  app.post('/api/assess', async (req: Request, res: Response) => {
    try {
      const proposal = req.body?.proposal;
      const trace = await engine.assessProposal(proposal, { persist: true });
      res.json(trace);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode || 500;
      const message = sanitizeErrorMessage(err instanceof Error ? err.message : String(err));
      res.status(status).json({ error: message });
    }
  });

  // RAG pipeline interactive walkthrough (optionally non-persistent)
  app.post('/api/pipeline/inspect', async (req: Request, res: Response) => {
    try {
      const proposal = req.body?.proposal;
      const persist = Boolean(req.body?.persist);
      const trace = await engine.assessProposal(proposal, { persist });
      res.json(trace);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode || 500;
      const message = sanitizeErrorMessage(err instanceof Error ? err.message : String(err));
      res.status(status).json({ error: message });
    }
  });

  // History
  app.get('/api/history/export.csv', (req: Request, res: Response) => {
    const rows = db.listAssessments({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      verdict: typeof req.query.verdict === 'string' ? req.query.verdict : undefined,
      outdated: typeof req.query.outdated === 'string' ? req.query.outdated : undefined,
    });

    const headers = [
      'id',
      'created_at',
      'verdict',
      'outdated',
      'outdated_reason',
      'proposal',
      'reasoning',
      'recommended_next_step',
      'required_approver',
      'missing_information',
      'citations',
      'model',
      'prompt_version',
      'latency_ms',
    ];

    const csvLines = [
      headers.map(csvCell).join(','),
      ...rows.map((r) =>
        [
          r.id,
          r.createdAt,
          r.verdict,
          r.outdated ? 'yes' : 'no',
          r.outdatedReason ?? '',
          r.proposal,
          r.reasoning,
          r.recommendedNextStep,
          r.requiredApprover ?? '',
          r.missingInformation.join('; '),
          r.citations.map((c) => `${c.document} p.${c.page} ${c.clause}`).join('; '),
          r.model,
          r.promptVersion,
          r.latencyMs,
        ]
          .map(csvCell)
          .join(',')
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="policyguard_assessment_history.csv"');
    res.send(csvLines.join('\n'));
  });

  app.get('/api/history', (req: Request, res: Response) => {
    const assessments = db.listAssessments({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      verdict: typeof req.query.verdict === 'string' ? req.query.verdict : undefined,
      outdated: typeof req.query.outdated === 'string' ? req.query.outdated : undefined,
    });
    res.json({ assessments });
  });

  app.get('/api/history/:id', (req: Request, res: Response) => {
    const record = db.getAssessmentById(String(req.params.id || ''));
    if (!record) {
      res.status(404).json({ error: 'Assessment record not found.' });
      return;
    }
    res.json(record);
  });

  // Evaluation
  app.get('/api/evaluation/suite', (_req: Request, res: Response) => {
    const counts = {
      Compliant: EVALUATION_SUITE.filter((c) => c.expectedVerdict === 'Compliant').length,
      'Non-Compliant': EVALUATION_SUITE.filter((c) => c.expectedVerdict === 'Non-Compliant').length,
      'Requires Approval': EVALUATION_SUITE.filter((c) => c.expectedVerdict === 'Requires Approval').length,
    };
    res.json({
      cases: EVALUATION_SUITE,
      counts,
      latestRun: db.getLatestEvaluationRun(),
      runs: db.listEvaluationRuns(8).map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        model: r.model,
        promptVersion: r.promptVersion,
        status: r.status,
        suiteSize: r.suiteSize,
        metrics: r.metrics,
      })),
    });
  });

  app.post('/api/evaluation/run', async (req: Request, res: Response) => {
    const docs = db.listDocuments();
    if (docs.length === 0 || db.countChunks() === 0) {
      res.status(409).json({ error: 'No indexed policies found. Seed or upload policy PDFs before running evaluation.' });
      return;
    }

    const rawLimit = Number(req.body?.limit);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 && rawLimit < EVALUATION_SUITE.length ? Math.floor(rawLimit) : undefined;

    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.flushHeaders?.();

    const total = limit ?? EVALUATION_SUITE.length;
    res.write(JSON.stringify({ type: 'start', total }) + '\n');

    try {
      const run = await evalRunner.runSuite({
        limit,
        onProgress: (done, count, last) => {
          res.write(JSON.stringify({ type: 'progress', done, total: count, result: last }) + '\n');
        },
      });
      res.write(JSON.stringify({ type: 'done', run }) + '\n');
    } catch (err) {
      const msg = sanitizeErrorMessage(err instanceof Error ? err.message : String(err));
      res.write(JSON.stringify({ type: 'error', error: msg }) + '\n');
    } finally {
      res.end();
    }
  });

  // Logs
  app.get('/api/logs', (_req: Request, res: Response) => {
    res.json({ logs: db.getRecentLogs(60) });
  });

  // Multer & Express error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    const message = sanitizeErrorMessage(err.message || 'Internal server error');
    res.status(400).json({ error: message });
  });

  // Frontend Vite / static hosting
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(settings.port, '0.0.0.0', () => {
    console.log(`PolicyGuard server listening on http://localhost:${settings.port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
