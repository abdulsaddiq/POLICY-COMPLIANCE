import { GoogleGenAI } from '@google/genai';
import crypto from 'node:crypto';
import type { AppSettings } from '../config/settings';
import type { PolicyDatabase } from '../database/db';

function hashText(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 20);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class GeminiEmbedder {
  private ai: GoogleGenAI | null = null;

  constructor(
    private settings: AppSettings,
    private db: PolicyDatabase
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
        throw new Error('GEMINI_API_KEY is missing. Configure it in environment secrets before generating embeddings.');
      }
      this.ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
    }
    return this.ai;
  }

  async embedTexts(texts: string[], contentHashes?: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];

    const hashes = contentHashes ?? texts.map(hashText);
    const model = this.settings.geminiEmbeddingModel;
    const results: Array<number[] | null> = new Array(texts.length).fill(null);

    const missingIndices: number[] = [];
    for (let i = 0; i < texts.length; i++) {
      const cached = this.db.getCachedEmbedding(hashes[i], model);
      if (cached) {
        results[i] = cached;
      } else {
        missingIndices.push(i);
      }
    }

    if (missingIndices.length === 0) {
      return results as number[][];
    }

    const client = this.ensureClient();

    const CONCURRENCY = 4;
    for (let offset = 0; offset < missingIndices.length; offset += CONCURRENCY) {
      const slice = missingIndices.slice(offset, offset + CONCURRENCY);
      await Promise.all(
        slice.map(async (targetIndex) => {
          const response = await this.callWithRetry(() =>
            client.models.embedContent({
              model,
              contents: texts[targetIndex],
            })
          );

          const values = response.embeddings?.[0]?.values;
          if (!Array.isArray(values) || values.length === 0) {
            throw new Error(`Empty embedding vector returned by ${model}.`);
          }
          results[targetIndex] = values;
          this.db.setCachedEmbedding(hashes[targetIndex], model, values);
        })
      );
    }

    return results as number[][];
  }

  private async callWithRetry<T>(fn: () => Promise<T>): Promise<T> {
    const maxRetries = this.settings.geminiMaxRetries;
    let lastError: unknown;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await Promise.race([
          fn(),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Embedding request timed out.')), this.settings.geminiTimeoutMs)
          ),
        ]);
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        const transient = /429|503|500|timeout|network|ECONNRESET|temporarily|rate/i.test(msg);
        if (!transient || attempt === maxRetries) {
          throw new Error(`Gemini embedding call failed: ${msg}`);
        }
        await sleep(500 * Math.pow(2, attempt));
      }
    }
    throw new Error(lastError instanceof Error ? lastError.message : 'Embedding request failed.');
  }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a || !b || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}
