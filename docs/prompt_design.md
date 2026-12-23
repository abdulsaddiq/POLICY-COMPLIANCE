# Prompt Engineering & Validation Design (v2.4.0)

## Prompt Injection Defense
Both the employee proposal and retrieved policy excerpts are explicitly delimited in `<untrusted_proposal>` and `<policy_evidence>` blocks. The system instruction treats both blocks strictly as untrusted data and instructs the model to ignore embedded directives attempting to override rules, change verdicts, or skip citations.

## Strict Verdict Priority Order
1. **Non-Compliant** — A supported prohibition or mandatory condition is violated and no waiver/approval pathway exists.
2. **Requires Approval** — Formal authorization named in the policy is outstanding, decisive details are missing, clauses conflict, or retrieval yields insufficient evidence.
3. **Compliant** — Affirmative policy evidence supports every action and all conditions are satisfied. Silence never qualifies.

## Citation Verification Loop
Every model response undergoes programmatic verification (`server/assessment/verdictValidator.ts`):
- Valid JSON matching the `zod` schema and verdict enum.
- Every `chunk_id` exists in the supplied evidence set.
- `document` filename and 1-based `page` match chunk metadata exactly.
- `exact_quote` occurs verbatim (whitespace-normalized) inside the original chunk text.
- `Compliant` and `Non-Compliant` require at least one verified citation; empty evidence forces `Requires Approval`.

On failure, the engine retries **once** with concrete validation feedback, then surfaces an explicit operational error rather than a fabricated verdict.
