import crypto from 'node:crypto';
import type { DocumentOrigin, PolicyChunk } from '../types';
import type { ExtractedPdfPage } from './pdfLoader';

export interface ChunkerOptions {
  maxChars: number;
  overlapChars: number;
  embeddingModel: string;
}

const CLAUSE_REGEX = /^(?:Section\s+\d+(?:\.\d+)*[:.\s—-]*|Clause\s+\d+(?:\.\d+)*[:.\s—-]*|\d+\.\d+(?:\.\d+)*\s+[A-Z]|\d+\.\s+[A-Z][A-Za-z ]{2,})/i;
const HEADING_REGEX = /^(?:[A-Z][A-Z0-9 &/,\-()]{4,60}|(?:[1-9]\d?)\.\s+[A-Z][^\n]{2,70})$/;

function detectClauseLabel(line: string): string | null {
  const trimmed = line.trim();
  const sectionMatch = trimmed.match(/^(Section\s+\d+(?:\.\d+)*)/i);
  if (sectionMatch) return sectionMatch[1];
  const clauseMatch = trimmed.match(/^(Clause\s+\d+(?:\.\d+)*)/i);
  if (clauseMatch) return clauseMatch[1];
  const numMatch = trimmed.match(/^(\d+\.\d+(?:\.\d+)*)\b/);
  if (numMatch) return `Section ${numMatch[1]}`;
  const topNumMatch = trimmed.match(/^(\d+)\.\s+[A-Z]/);
  if (topNumMatch) return `Section ${topNumMatch[1]}`;
  return null;
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function stableHash(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex').slice(0, 16);
}

/**
 * Splits extracted PDF pages into overlapping semantic chunks grouped by section/clause headings,
 * keeping exact original text and 1-based page provenance intact.
 */
export function chunkPolicyPages(params: {
  documentId: string;
  documentName: string;
  documentTitle: string;
  origin: DocumentOrigin;
  pages: ExtractedPdfPage[];
  options: ChunkerOptions;
}): PolicyChunk[] {
  const { documentId, documentName, documentTitle, origin, pages, options } = params;
  const maxChars = Math.max(250, options.maxChars);
  const overlapChars = Math.min(Math.max(0, options.overlapChars), Math.floor(maxChars * 0.45));
  const now = new Date().toISOString();

  const chunks: PolicyChunk[] = [];
  let activeClause = 'General';
  let activeHeading = documentTitle;

  for (const page of pages) {
    if (page.isEmpty || !page.text.trim()) continue;

    const rawLines = page.text.split('\n').map((l) => l.trim()).filter(Boolean);

    // Group lines into logical blocks starting at clause/heading boundaries
    interface Block {
      clause: string;
      heading: string;
      lines: string[];
    }
    const blocks: Block[] = [];
    let currentBlock: Block = { clause: activeClause, heading: activeHeading, lines: [] };

    for (const line of rawLines) {
      // Ignore pure page-number footers
      if (/^page\s+\d+\s+of\s+\d+$/i.test(line)) continue;

      const detectedClause = detectClauseLabel(line);
      const isHeadingLine = CLAUSE_REGEX.test(line) || HEADING_REGEX.test(line);

      if (detectedClause && (currentBlock.lines.length > 0)) {
        blocks.push(currentBlock);
        activeClause = detectedClause;
        activeHeading = line.slice(0, 90);
        currentBlock = { clause: activeClause, heading: activeHeading, lines: [line] };
      } else {
        if (detectedClause) {
          activeClause = detectedClause;
          activeHeading = line.slice(0, 90);
          currentBlock.clause = activeClause;
          currentBlock.heading = activeHeading;
        } else if (isHeadingLine && currentBlock.lines.length === 0) {
          activeHeading = line.slice(0, 90);
          currentBlock.heading = activeHeading;
        }
        currentBlock.lines.push(line);
      }
    }
    if (currentBlock.lines.length > 0) {
      blocks.push(currentBlock);
    }

    // Merge tiny blocks or split oversized blocks while maintaining overlap within each page
    let pageChunkIndex = 0;
    let bufferText = '';
    let bufferClause = blocks[0]?.clause ?? activeClause;
    let bufferHeading = blocks[0]?.heading ?? activeHeading;

    const flushBuffer = (textToFlush: string, clause: string, heading: string) => {
      const cleaned = textToFlush.trim();
      if (cleaned.length < 30) return;
      pageChunkIndex += 1;
      const contentHash = stableHash(cleaned);
      const id = `${documentId}_p${page.pageNumber}_c${pageChunkIndex}_${contentHash.slice(0, 8)}`;
      chunks.push({
        id,
        documentId,
        documentName,
        documentTitle,
        origin,
        pageNumber: page.pageNumber,
        sectionClause: clause,
        heading,
        text: cleaned,
        contentHash,
        charCount: cleaned.length,
        tokenEstimate: estimateTokens(cleaned),
        embeddingModel: options.embeddingModel,
        createdAt: now,
      });
    };

    for (const block of blocks) {
      const blockText = block.lines.join('\n').trim();
      if (!blockText) continue;

      if (blockText.length > maxChars) {
        if (bufferText.trim()) {
          flushBuffer(bufferText, bufferClause, bufferHeading);
          bufferText = '';
        }
        // Split large block along sentence/line boundaries with overlap
        let start = 0;
        while (start < blockText.length) {
          let end = Math.min(start + maxChars, blockText.length);
          if (end < blockText.length) {
            const newlineBreak = blockText.lastIndexOf('\n', end);
            const sentenceBreak = blockText.lastIndexOf('. ', end);
            if (newlineBreak > start + Math.floor(maxChars * 0.55)) {
              end = newlineBreak;
            } else if (sentenceBreak > start + Math.floor(maxChars * 0.55)) {
              end = sentenceBreak + 1;
            }
          }
          const slice = blockText.slice(start, end).trim();
          flushBuffer(slice, block.clause, block.heading);
          if (end >= blockText.length) break;
          start = Math.max(start + 1, end - overlapChars);
        }
        bufferClause = block.clause;
        bufferHeading = block.heading;
        continue;
      }

      const candidate = bufferText ? `${bufferText}\n\n${blockText}` : blockText;
      if (candidate.length <= maxChars) {
        if (!bufferText) {
          bufferClause = block.clause;
          bufferHeading = block.heading;
        } else if (block.clause !== bufferClause && bufferText.length < 180) {
          bufferClause = block.clause;
          bufferHeading = block.heading;
        }
        bufferText = candidate;
      } else {
        flushBuffer(bufferText, bufferClause, bufferHeading);
        let tail = '';
        if (overlapChars > 0 && bufferText.length > overlapChars) {
          const rawTail = bufferText.slice(-overlapChars);
          const firstSpace = rawTail.search(/\s/);
          tail = (firstSpace > 0 ? rawTail.slice(firstSpace) : rawTail).trim();
        } else if (overlapChars > 0) {
          tail = bufferText.trim();
        }
        bufferText = tail ? `${tail}\n\n${blockText}` : blockText;
        bufferClause = block.clause;
        bufferHeading = block.heading;
      }
    }

    if (bufferText.trim()) {
      flushBuffer(bufferText, bufferClause, bufferHeading);
    }
  }

  return chunks;
}
