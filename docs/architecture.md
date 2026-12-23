# Architecture & Data Flow

## RAG Fundamentals
Retrieval-Augmented Generation grounds LLM judgments in authoritative, versioned source documents rather than parametric model memory. In PolicyGuard:

1. **Ingestion (`server/ingestion/`)**: Validates PDF magic bytes (`%PDF-`), file size, EOF marker, encryption, and SHA-256 content hashes. Extracts text page-by-page (1-based PDF page numbers), reconstructing reading order and explicitly flagging empty/scanned pages (OCR is out of scope). Chunks text along clause/heading boundaries with character overlap and caches `gemini-embedding-2` vectors in SQLite (`embedding_cache`).
2. **Retrieval & Reranking (`server/retrieval/retriever.ts`)**: Decomposes multi-action proposals into sub-queries while preserving shared context (currencies, dates, locations). Combines dense cosine similarity with BM25 lexical scoring to gather Top-K candidates, then applies a deterministic pairwise reranker weighting semantic similarity, BM25 saturation, bigram phrase overlap, numeric/currency alignment, exception/approval cues, and prohibition/negation signals.
3. **Assessment & Verification (`server/assessment/`)**: Wraps user proposals and policy excerpts inside XML data fences (`<untrusted_proposal>`, `<policy_evidence>`), calls Gemini (`gemini-helium`) via the Interactions API with strict JSON schema output, verifies every citation (`chunk_id`, filename, 1-based page, verbatim substring quote), rejects uncited `Compliant`/`Non-Compliant` outcomes, retries once with validation feedback, and persists complete snapshots to SQLite.

## Storage Layout
- `data/policies/samples/` — 5 clearly labeled sample PDFs generated on startup.
- `data/policies/uploads/` — User-uploaded PDFs (gitignored).
- `data/app.db` — SQLite WAL database containing `documents`, `chunks`, `embedding_cache`, `assessments`, `event_logs`, and `evaluation_runs`.

## Consistency & Freshness
Deleting or re-indexing a policy removes or replaces its document and chunk rows while preserving historical assessment snapshots marked `outdated = 1` with an explicit reason and date.
