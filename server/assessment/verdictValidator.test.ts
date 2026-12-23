import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAssessmentOutput } from './verdictValidator';
import type { EvidenceSnapshotItem } from '../types';

const SAMPLE_EVIDENCE: EvidenceSnapshotItem[] = [
  {
    chunk_id: 'doc_travel_p2_c1_abc',
    document: 'sample_travel_policy.pdf',
    document_id: 'doc_travel',
    page: 2,
    clause: 'Section 2.2',
    heading: 'Section 2.2 First Class Prohibition',
    text: 'Section 2.2 First Class Prohibition. First-class commercial airfare is strictly prohibited on all company-funded travel regardless of flight duration.',
    reranker_score: 0.78,
    initial_rank: 1,
    rerank_rank: 1,
    selection_reason: 'Top reranked clause',
  },
];

test('validateAssessmentOutput accepts valid cited Non-Compliant JSON', () => {
  const raw = JSON.stringify({
    verdict: 'Non-Compliant',
    reasoning: 'First-class airfare is strictly prohibited regardless of flight duration.',
    citations: [
      {
        document: 'sample_travel_policy.pdf',
        page: 2,
        clause: 'Section 2.2',
        exact_quote: 'First-class commercial airfare is strictly prohibited on all company-funded travel',
        chunk_id: 'doc_travel_p2_c1_abc',
      },
    ],
    recommended_next_step: 'Book Economy or Premium Economy instead.',
    required_approver: null,
    missing_information: [],
  });
  const res = validateAssessmentOutput(raw, SAMPLE_EVIDENCE);
  assert.equal(res.valid, true);
  assert.equal(res.data?.verdict, 'Non-Compliant');
});

test('validateAssessmentOutput rejects fabricated chunk_id, mismatched page, and altered quote', () => {
  const badChunk = JSON.stringify({
    verdict: 'Non-Compliant',
    reasoning: 'Violation found in an unsupplied clause.',
    citations: [
      {
        document: 'sample_travel_policy.pdf',
        page: 2,
        clause: 'Section 2.2',
        exact_quote: 'First-class commercial airfare is strictly prohibited',
        chunk_id: 'fake_chunk_id',
      },
    ],
    recommended_next_step: 'Change cabin.',
    required_approver: null,
    missing_information: [],
  });
  assert.equal(validateAssessmentOutput(badChunk, SAMPLE_EVIDENCE).valid, false);

  const badPage = JSON.stringify({
    verdict: 'Non-Compliant',
    reasoning: 'Violation found.',
    citations: [
      {
        document: 'sample_travel_policy.pdf',
        page: 9,
        clause: 'Section 2.2',
        exact_quote: 'First-class commercial airfare is strictly prohibited',
        chunk_id: 'doc_travel_p2_c1_abc',
      },
    ],
    recommended_next_step: 'Change cabin.',
    required_approver: null,
    missing_information: [],
  });
  assert.equal(validateAssessmentOutput(badPage, SAMPLE_EVIDENCE).valid, false);

  const badQuote = JSON.stringify({
    verdict: 'Non-Compliant',
    reasoning: 'Violation found.',
    citations: [
      {
        document: 'sample_travel_policy.pdf',
        page: 2,
        clause: 'Section 2.2',
        exact_quote: 'Managers can waive first-class airfare anytime they prefer',
        chunk_id: 'doc_travel_p2_c1_abc',
      },
    ],
    recommended_next_step: 'Change cabin.',
    required_approver: null,
    missing_information: [],
  });
  assert.equal(validateAssessmentOutput(badQuote, SAMPLE_EVIDENCE).valid, false);
});

test('validateAssessmentOutput rejects uncited Compliant/Non-Compliant and enforces Requires Approval on empty evidence', () => {
  const uncited = JSON.stringify({
    verdict: 'Compliant',
    reasoning: 'No policy forbade this request so it seems fine.',
    citations: [],
    recommended_next_step: 'Proceed.',
    required_approver: null,
    missing_information: [],
  });
  assert.equal(validateAssessmentOutput(uncited, SAMPLE_EVIDENCE).valid, false);

  const emptyGap = JSON.stringify({
    verdict: 'Requires Approval',
    reasoning: 'No indexed policy covers office pets; silence does not grant permission.',
    citations: [],
    recommended_next_step: 'Ask People Operations for guidance.',
    required_approver: null,
    missing_information: ['Applicable office pet policy'],
  });
  assert.equal(validateAssessmentOutput(emptyGap, []).valid, true);
});
