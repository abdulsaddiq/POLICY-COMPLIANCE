import test from 'node:test';
import assert from 'node:assert/strict';
import { decomposeProposalIntoQueries, validateProposalInput } from './inputValidator';

test('validateProposalInput rejects empty, short, oversized, and non-proposal chat', () => {
  assert.equal(validateProposalInput('').valid, false);
  assert.equal(validateProposalInput('hello').valid, false);
  assert.equal(validateProposalInput('hi there thanks').valid, false);
  assert.equal(validateProposalInput('a'.repeat(4005)).valid, false);
  assert.equal(validateProposalInput('12345 67890 !@#$%').valid, false);
});

test('validateProposalInput accepts real proposals and strips control characters', () => {
  const res = validateProposalInput('Booking a $200 hotel\x00 in Chicago for 2 nights.');
  assert.equal(res.valid, true);
  assert.ok(!res.normalizedProposal.includes('\x00'));
});

test('decomposeProposalIntoQueries splits multi-action proposals while keeping shared context', () => {
  const queries = decomposeProposalIntoQueries(
    'During an international client trip, I plan to book a Business Class flight to London and also host a $500 client dinner.'
  );
  assert.ok(queries.length >= 2);
  assert.ok(queries.some((q) => q.toLowerCase().includes('international') && q.toLowerCase().includes('dinner')));
});
