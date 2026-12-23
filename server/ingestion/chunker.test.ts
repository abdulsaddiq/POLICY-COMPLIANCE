import test from 'node:test';
import assert from 'node:assert/strict';
import { chunkPolicyPages } from './chunker';
import { sanitizeFilename, resolveSafeChildPath } from '../config/settings';
import { validatePdfBuffer } from './pdfLoader';

test('chunkPolicyPages preserves 1-based page provenance and detects clauses', () => {
  const chunks = chunkPolicyPages({
    documentId: 'doc_test',
    documentName: 'travel.pdf',
    documentTitle: 'Travel Policy',
    origin: 'sample',
    pages: [
      {
        pageNumber: 1,
        charCount: 300,
        isEmpty: false,
        text: [
          '1. Scope and Definitions',
          'Section 1.1 Domestic travel means trips within the employee country of employment and under $1,500 USD total cost.',
          'Section 1.2 Booking Channel requires all flights and hotels to be booked in the corporate portal unless direct is 15% cheaper.',
        ].join('\n'),
      },
      {
        pageNumber: 2,
        charCount: 10,
        isEmpty: true,
        text: '',
      },
      {
        pageNumber: 3,
        charCount: 220,
        isEmpty: false,
        text: 'Section 2.2 First Class Prohibition. First-class commercial airfare is strictly prohibited on all company-funded travel regardless of duration.',
      },
    ],
    options: {
      maxChars: 160,
      overlapChars: 30,
      embeddingModel: 'gemini-embedding-2',
    },
  });

  assert.ok(chunks.length >= 2);
  assert.ok(chunks.every((c) => c.pageNumber === 1 || c.pageNumber === 3));
  assert.ok(chunks.some((c) => c.pageNumber === 3 && c.sectionClause.includes('Section 2.2')));
  assert.ok(chunks.every((c) => c.documentName === 'travel.pdf'));
});

test('sanitizeFilename prevents path traversal and enforces .pdf extension', () => {
  assert.equal(sanitizeFilename('../../etc/passwd'), 'passwd.pdf');
  assert.equal(sanitizeFilename('Q4 Travel Policy (Final)!!.PDF'), 'Q4_Travel_Policy_Final_.PDF');
  const resolved = resolveSafeChildPath('/tmp/policies', '../evil.pdf');
  assert.equal(resolved, '/tmp/policies/evil.pdf');
});

test('validatePdfBuffer rejects empty, non-PDF, and truncated files', () => {
  assert.equal(validatePdfBuffer(Buffer.alloc(0), 1024 * 1024).valid, false);
  assert.equal(validatePdfBuffer(Buffer.from('not a pdf at all'), 1024 * 1024).valid, false);
  assert.equal(validatePdfBuffer(Buffer.from('%PDF-1.7 truncated content'), 1024 * 1024).valid, false);
  assert.equal(validatePdfBuffer(Buffer.from('%PDF-1.7 valid body %%EOF'), 1024 * 1024).valid, true);
});
