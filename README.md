# PolicyGuard — AI Policy Compliance Assessment System (RAG)

An evidence-backed policy compliance assessment application built with Retrieval-Augmented Generation (RAG), persistent PDF indexing, hybrid semantic + lexical retrieval, pairwise reranking, structured Gemini assessments, strict citation verification, and a frozen 30-case evaluation suite.

## Architecture Adaptation

This repository runs inside the full-stack Node.js + Express + React/Vite runtime (`server.ts`, port `3000`) with zero external services required beyond `GEMINI_API_KEY`:

| Layer | Implementation |
| :--- | :--- |
| Server / API | Express 4 + TypeScript (`server.ts`) |
| Frontend UI | React 19 + Tailwind CSS v4 (6 responsive views) |
| PDF Extraction & Sample Generation | `pdfjs-dist` (1-based page text & reading-order extraction) + `pdf-lib` (encryption checks & 5 sample policy PDFs) |
| Persistent Database & Vector Cache | Built-in SQLite (`node:sqlite`, `data/app.db`) storing documents, chunks, embeddings cache, assessments, logs, and evaluation runs |
| Embeddings | `@google/genai` `gemini-embedding-2` (batched, cached by content hash) |
| Generation & Structured Reasoning | `@google/genai` Interactions API (`gemini-helium`, `response_format` JSON schema, `store: false`) |
| Testing | Node built-in test runner (`node:test`) via `tsx --test` |

> **Note:** On startup, PolicyGuard generates and indexes 5 clearly labeled sample PDFs covering Travel, Expenses, Procurement, Data Security, and Remote Work inside `data/policies/samples/`. Uploaded real PDFs are stored separately under `data/policies/uploads/`.

## Environment Variables

Configure variables via `.env` or runtime secrets (never commit secrets):

- `GEMINI_API_KEY` — Required for live embeddings and compliance checks (`AI_PROVIDER="gemini_api"`).
- `AI_PROVIDER` — `"gemini_api"` (default) or `"vertex_ai"`.
- `GEMINI_MODEL` — Default `"gemini-helium"`.
- `GEMINI_EMBEDDING_MODEL` — Default `"gemini-embedding-2"`.
- `GEMINI_THINKING_LEVEL` — `"minimal"`, `"low"` (default), `"medium"`, or `"high"`.
- `GEMINI_TIMEOUT_MS` — Request timeout (default `45000`).
- `GEMINI_MAX_RETRIES` — Bounded exponential backoff retries (default `2`).
- `GOOGLE_CLOUD_PROJECT` / `GOOGLE_CLOUD_LOCATION` — Settings for Vertex AI deployment mode.
- `RAG_TOP_K`, `RAG_FINAL_K`, `RAG_MIN_RELEVANCE_SCORE`, `CHUNK_MAX_CHARS`, `CHUNK_OVERLAP_CHARS`.
- `DATA_DIR` — Persistent directory root for `policies/` and `app.db`.

## Local Commands

```bash
npm install
npm run test     # Unit tests (chunking, sanitization, input validation, citation verifier, metrics)
npm run lint     # TypeScript check
npm run build    # Production Vite build
npm run dev      # Full-stack server on http://localhost:3000
```

## Documentation Suite

- [docs/architecture.md](docs/architecture.md) — RAG fundamentals, data flow, persistence, and consistency guarantees
- [docs/model_selection.md](docs/model_selection.md) — Embedding, reranking, and Gemini model rationale
- [docs/prompt_design.md](docs/prompt_design.md) — Prompt `v2.4.0`, injection defenses, verdict priority, and validation loop
- [docs/ai_ethics.md](docs/ai_ethics.md) — Privacy disclosure, human-in-the-loop governance, fairness testing, and limitations
- [docs/presentation.md](docs/presentation.md) — Executive slide outline and business value
- [docs/demo_script.md](docs/demo_script.md) — Live walkthrough script
