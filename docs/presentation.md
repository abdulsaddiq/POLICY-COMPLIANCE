# PolicyGuard Presentation Outline

1. **Problem Statement**: Manual PDF policy reviews are slow, inconsistent, and error-prone across travel, procurement, expenses, security, and remote work.
2. **Solution**: PolicyGuard replaces manual searches with an evidence-backed verdict, concise reasoning, exact PDF filename/page/clause quote, required approver, and practical next step.
3. **Architecture**: End-to-end RAG pipeline with SHA-256 deduplicated PDF ingestion, clause-aware chunking, cached `gemini-embedding-2` vectors in SQLite, hybrid retrieval + pairwise reranking, and `gemini-helium` structured JSON assessment.
4. **Trust & Safety**: Untrusted data fencing against prompt injection, strict verdict priority (`Non-Compliant > Requires Approval > Compliant`), programmatic verbatim citation checking, retry-once feedback, and operational error isolation.
5. **Evaluation & Governance**: Frozen 30-case balanced suite (10 per verdict) measuring accuracy, precision/recall/F1, confusion matrix, retrieval Hit@k & MRR before/after reranking, citation correctness, latency, and fairness consistency.
6. **Business Value & Next Steps**: Faster pre-submission compliance checks, audit-ready snapshots flagged when policies change, clear human-in-the-loop governance. Add SSO/RBAC and Vertex AI VPC hosting for enterprise rollout.
