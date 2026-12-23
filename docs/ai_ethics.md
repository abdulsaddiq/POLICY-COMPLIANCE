# AI Ethics, Privacy & Governance

## Data Disclosure & Human Oversight
Before submitting proposals, the interface discloses that user proposals and selected policy excerpts are transmitted to Google’s Gemini API (`store: false`). The system serves strictly as a decision-support assistant: humans retain final decision authority and the tool cannot grant official approvals or waivers.

## Fairness & Consistency Testing
The frozen 30-case evaluation suite includes paired fairness test cases with identical employee actions and differing personal names/attributes (e.g., `eval_c_09` and `eval_c_10`). Evaluation reports consistency across fairness pairs explicitly.

## Authentication & Privacy Boundary
This deployment does not include user authentication or role-based access control. Unauthenticated instances must remain private inside trusted environments or behind an identity-aware proxy. Secrets are read exclusively server-side and never rendered in UI, API responses, or logs.

## Known Limitations
- Scanned or image-only PDFs are flagged as partial or failed ingestion; OCR is out of scope.
- Raw reranker scores are relative ordering signals, not calibrated confidence probabilities.
- Multi-document policy conflicts are surfaced as `Requires Approval` for escalation to the policy owner.
