import path from 'node:path';
import fs from 'node:fs';

export type AIProvider = 'gemini_api' | 'vertex_ai';

export interface AppSettings {
  port: number;
  aiProvider: AIProvider;
  geminiApiKey: string;
  geminiModel: string;
  geminiEmbeddingModel: string;
  geminiThinkingLevel: 'minimal' | 'low' | 'medium' | 'high';
  geminiTimeoutMs: number;
  geminiMaxRetries: number;
  googleCloudProject: string;
  googleCloudLocation: string;
  ragTopK: number;
  ragFinalK: number;
  ragMinRelevanceScore: number;
  chunkMaxChars: number;
  chunkOverlapChars: number;
  dataDir: string;
  samplesDir: string;
  uploadsDir: string;
  dbPath: string;
  maxUploadBytes: number;
  promptVersion: string;
}

function parseIntEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

function parseFloatEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

export function loadSettings(): AppSettings {
  const rootDir = process.cwd();
  const rawDataDir = process.env.DATA_DIR || 'data';
  const dataDir = path.resolve(rootDir, rawDataDir);
  const samplesDir = path.join(dataDir, 'policies', 'samples');
  const uploadsDir = path.join(dataDir, 'policies', 'uploads');
  const dbPath = path.join(dataDir, 'app.db');

  const rawProvider = (process.env.AI_PROVIDER || 'gemini_api').toLowerCase();
  const aiProvider: AIProvider = rawProvider === 'vertex_ai' ? 'vertex_ai' : 'gemini_api';

  const rawThinking = (process.env.GEMINI_THINKING_LEVEL || 'high').toLowerCase();
  const geminiThinkingLevel: AppSettings['geminiThinkingLevel'] =
    rawThinking === 'minimal' || rawThinking === 'low' || rawThinking === 'medium' || rawThinking === 'high'
      ? rawThinking
      : 'high';

  return {
    port: parseIntEnv('PORT', 3000, 1, 65535),
    aiProvider,
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-helium',
    geminiEmbeddingModel: process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-2',
    geminiThinkingLevel,
    geminiTimeoutMs: parseIntEnv('GEMINI_TIMEOUT_MS', 90000, 5000, 180000),
    geminiMaxRetries: parseIntEnv('GEMINI_MAX_RETRIES', 2, 0, 5),
    googleCloudProject: process.env.GOOGLE_CLOUD_PROJECT || '',
    googleCloudLocation: process.env.GOOGLE_CLOUD_LOCATION || 'us-central1',
    ragTopK: parseIntEnv('RAG_TOP_K', 14, 3, 50),
    ragFinalK: parseIntEnv('RAG_FINAL_K', 6, 1, 15),
    ragMinRelevanceScore: parseFloatEnv('RAG_MIN_RELEVANCE_SCORE', 0.14, 0, 1),
    chunkMaxChars: parseIntEnv('CHUNK_MAX_CHARS', 1100, 300, 3000),
    chunkOverlapChars: parseIntEnv('CHUNK_OVERLAP_CHARS', 180, 0, 600),
    dataDir,
    samplesDir,
    uploadsDir,
    dbPath,
    maxUploadBytes: parseIntEnv('MAX_UPLOAD_BYTES', 15 * 1024 * 1024, 1024, 50 * 1024 * 1024),
    promptVersion: 'v2.4.0',
  };
}

export function ensureStorageDirs(settings: AppSettings): void {
  fs.mkdirSync(settings.samplesDir, { recursive: true });
  fs.mkdirSync(settings.uploadsDir, { recursive: true });
}

export function resolveSafeChildPath(baseDir: string, fileName: string): string {
  const sanitizedBase = path.resolve(baseDir);
  const resolved = path.resolve(sanitizedBase, path.basename(fileName));
  if (!resolved.startsWith(sanitizedBase + path.sep)) {
    throw new Error('Resolved path escapes storage directory.');
  }
  return resolved;
}

export function sanitizeUserFolder(userId: string): string {
  const cleaned = String(userId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned) {
    throw new Error('Invalid user identifier for storage path.');
  }
  return cleaned;
}

export function resolveUserUploadDir(uploadsDir: string, userId: string): string {
  const base = path.resolve(uploadsDir);
  const folder = sanitizeUserFolder(userId);
  const dir = path.resolve(base, folder);
  if (!dir.startsWith(base + path.sep)) {
    throw new Error('Resolved user upload directory escapes storage root.');
  }
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function resolveSafeUploadPath(uploadsDir: string, storedFilePath: string): string {
  const base = path.resolve(uploadsDir);
  const resolved = path.resolve(storedFilePath);
  if (!resolved.startsWith(base + path.sep)) {
    throw new Error('Resolved upload path escapes storage directory.');
  }
  return resolved;
}

export function sanitizeFilename(rawName: string): string {
  const base = path.basename(rawName || 'policy.pdf');
  const cleaned = base
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
  if (!cleaned) return 'policy.pdf';
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
}

export function validateStartupConfig(settings: AppSettings): string[] {
  const warnings: string[] = [];
  if (settings.aiProvider === 'gemini_api' && !settings.geminiApiKey) {
    warnings.push('GEMINI_API_KEY is not set; live Gemini embeddings and compliance checks will report an operational error until configured.');
  }
  if (settings.aiProvider === 'vertex_ai' && !settings.googleCloudProject) {
    warnings.push('AI_PROVIDER is vertex_ai but GOOGLE_CLOUD_PROJECT is not set.');
  }
  if (settings.chunkOverlapChars >= settings.chunkMaxChars) {
    warnings.push('CHUNK_OVERLAP_CHARS must be smaller than CHUNK_MAX_CHARS.');
  }
  return warnings;
}

export const SETTINGS = loadSettings();
