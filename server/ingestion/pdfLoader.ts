import crypto from 'node:crypto';
import fs from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument } from 'pdf-lib';

export interface ExtractedPdfPage {
  pageNumber: number; // 1-based PDF page number
  text: string;
  charCount: number;
  isEmpty: boolean;
}

export interface PdfExtractionResult {
  pageCount: number;
  extractedPageCount: number;
  emptyPages: number[];
  pages: ExtractedPdfPage[];
  warnings: string[];
  title: string;
  effectiveDate: string | null;
  sha256: string;
  sizeBytes: number;
}

export function computeSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function validatePdfBuffer(buffer: Buffer, maxBytes: number): { valid: boolean; error?: string } {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: 'File is empty (0 bytes).' };
  }
  if (buffer.length > maxBytes) {
    const mb = (maxBytes / (1024 * 1024)).toFixed(1);
    return { valid: false, error: `File exceeds the maximum allowed size of ${mb} MB.` };
  }
  // Verify actual PDF magic bytes in the header (allow minor leading whitespace/BOM)
  const headerSlice = buffer.subarray(0, 4096).toString('latin1');
  if (!headerSlice.includes('%PDF-')) {
    const trimmedStart = headerSlice.trimStart().slice(0, 64).toLowerCase();
    if (trimmedStart.startsWith('<!doctype') || trimmedStart.startsWith('<html') || trimmedStart.startsWith('{')) {
      return {
        valid: false,
        error: 'This file is not a real PDF (it contains web page or error text). Please download a fresh copy and upload it again.',
      };
    }
    return { valid: false, error: 'Invalid file type: missing %PDF- header signature.' };
  }
  if (!buffer.subarray(Math.max(0, buffer.length - 65536)).toString('latin1').includes('%%EOF')) {
    return { valid: false, error: 'PDF appears truncated or corrupted (missing %%EOF marker).' };
  }
  return { valid: true };
}

export async function extractPdfFromBuffer(
  buffer: Buffer,
  fallbackTitle: string,
  maxBytes: number
): Promise<PdfExtractionResult> {
  const validation = validatePdfBuffer(buffer, maxBytes);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const sha256 = computeSha256(buffer);
  const warnings: string[] = [];

  // Use pdfjs-dist as the primary parser — handles real-world PDF 1.7/2.0, XRef streams,
  // incremental updates, browser/Word/Google Docs exports far more reliably than pdf-lib.
  let loadingTask: ReturnType<typeof getDocument> | null = null;
  let pdfDoc: Awaited<ReturnType<typeof getDocument>['promise']>;
  try {
    loadingTask = getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      disableFontFace: true,
      verbosity: 0,
    });
    pdfDoc = await loadingTask.promise;
  } catch (err) {
    if (loadingTask) {
      await loadingTask.destroy().catch(() => undefined);
    }
    const name = err instanceof Error ? err.name : '';
    const msg = err instanceof Error ? err.message : String(err);
    if (name === 'PasswordException' || /encrypt|password/i.test(msg)) {
      throw new Error('Encrypted or password-protected PDFs are not supported. Upload an unlocked copy.');
    }
    // Secondary check with pdf-lib only to surface clear password errors if applicable
    try {
      await PDFDocument.load(buffer, { ignoreEncryption: false });
    } catch (libErr) {
      const libMsg = libErr instanceof Error ? libErr.message : String(libErr);
      if (/encrypt|password/i.test(libMsg)) {
        throw new Error('Encrypted or password-protected PDFs are not supported. Upload an unlocked copy.');
      }
    }
    throw new Error(`PDF integrity check failed: ${msg}`);
  }

  const pageCount = pdfDoc.numPages;

  if (pageCount === 0) {
    await loadingTask.destroy();
    throw new Error('PDF contains zero pages.');
  }

  const pages: ExtractedPdfPage[] = [];
  const emptyPages: number[] = [];

  for (let i = 1; i <= pageCount; i++) {
    const page = await pdfDoc.getPage(i);
    const textContent = await page.getTextContent({ includeMarkedContent: false });
    const rawItems = textContent.items as Array<{ str?: string; hasEOL?: boolean; transform?: number[] }>;

    // Reconstruct reading order lines using Y-coordinate grouping so tables and headings stay coherent
    const lines: string[] = [];
    let currentLine = '';
    let lastY: number | null = null;

    for (const item of rawItems) {
      if (typeof item.str !== 'string') continue;
      const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = item.str;
      } else {
        if (currentLine && item.str && !currentLine.endsWith(' ') && !item.str.startsWith(' ')) {
          currentLine += ' ';
        }
        currentLine += item.str;
      }
      if (item.hasEOL) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = '';
        lastY = null;
      } else if (y !== null) {
        lastY = y;
      }
    }
    if (currentLine.trim()) lines.push(currentLine.trim());

    const normalizedText = lines
      .map((line) => line.replace(/[ \t]+/g, ' ').trim())
      .filter((line) => line.length > 0)
      .join('\n');

    const isEmpty = normalizedText.replace(/\s+/g, '').length < 15;
    if (isEmpty) {
      emptyPages.push(i);
    }

    pages.push({
      pageNumber: i,
      text: normalizedText,
      charCount: normalizedText.length,
      isEmpty,
    });
  }

  let metadataTitle = fallbackTitle;
  try {
    const meta = await pdfDoc.getMetadata();
    const info = meta?.info as Record<string, unknown> | undefined;
    if (info && typeof info.Title === 'string' && info.Title.trim().length > 2) {
      metadataTitle = info.Title.trim();
    }
  } catch {
    // Metadata optional
  }

  await loadingTask.destroy();

  const extractedPageCount = pageCount - emptyPages.length;
  if (extractedPageCount === 0) {
    throw new Error('No extractable text was found on any page. Scanned/image-only PDFs require OCR, which is out of scope.');
  }

  if (emptyPages.length > 0) {
    warnings.push(
      `Partial extraction: ${emptyPages.length} of ${pageCount} page(s) contained no extractable text (pages: ${emptyPages.join(', ')}). OCR is out of scope; these pages were skipped.`
    );
  }

  const firstPageText = pages.find((p) => !p.isEmpty)?.text ?? '';
  const dateMatch = firstPageText.match(/Effective\s+Date\s*:\s*([A-Za-z0-9,\- ]{4,25})/i);
  const effectiveDate = dateMatch ? dateMatch[1].trim() : null;

  return {
    pageCount,
    extractedPageCount,
    emptyPages,
    pages,
    warnings,
    title: metadataTitle,
    effectiveDate,
    sha256,
    sizeBytes: buffer.length,
  };
}

export async function extractPdfFromFile(
  filePath: string,
  fallbackTitle: string,
  maxBytes: number
): Promise<PdfExtractionResult> {
  const buffer = fs.readFileSync(filePath);
  return extractPdfFromBuffer(buffer, fallbackTitle, maxBytes);
}
