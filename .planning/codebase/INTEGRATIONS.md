# External Integrations

**Analysis Date:** 2026-04-11

## APIs & External Services

**Google Gemini API:**
- LLM for chat responses, quiz generation, study guide creation
  - SDK/Client: Direct REST API calls (googleapis 171.4.0 for PDF vision)
  - Auth: `GEMINI_API_KEY` (required, no default)
  - Endpoints: `https://generativelanguage.googleapis.com/v1beta`
  - Models used:
    - `gemini-2.5-flash` (default) - Text generation
    - `gemini-embedding-001` (default) - Text embeddings (768 dimensions)
  - Files: `src/lib/ai/gemini.ts`, `src/lib/ai/pdf-extract.ts`

**Ollama (Local/Self-Hosted):**
- Alternative AI provider for text generation and embeddings
  - SDK/Client: Custom HTTP client via fetch
  - Auth: None (local service)
  - Base URL: `OLLAMA_URL` (default: http://localhost:11434)
  - Models:
    - Text: `OLLAMA_MODEL` (default: gpt-oss:20b)
    - Embeddings: `OLLAMA_EMBED_MODEL` (default: nomic-embed-text)
  - Files: `src/lib/ai/ollama.ts`
  - Provider selection: `AI_PROVIDER` env var ("ollama" | "gemini")

**Google Drive (via googleapis):**
- Document ingestion and storage
  - Auth: OAuth token stored in `.gdrive-token.json`
  - Used by: Data ingestion pipeline for textbook uploads

## Data Storage

**Database:**
- Supabase PostgreSQL with pgvector extension
  - Connection: `NEXT_PUBLIC_SUPABASE_URL` (public), `NEXT_PUBLIC_SUPABASE_ANON_KEY` (public)
  - Service role: `SUPABASE_SERVICE_ROLE_KEY` (private, for RAG retrieval)
  - Client libraries:
    - Browser: `@supabase/ssr` + `@supabase/supabase-js`
    - Server: `@supabase/ssr` with Next.js cookies
  - Direct queries: `pg` client (for raw SQL in scripts)
  - Vector search: pgvector with cosine similarity (ivfflat indexes)
  - Files: `src/lib/supabase/client.ts`, `src/lib/supabase/server.ts`, `supabase/schema.sql`

**Tables:**
- `profiles` - Student accounts (auth integration)
- `subjects` - Year 12 subject metadata (17 subjects across sciences/arts/common paths)
- `documents` - Textbooks and reference materials
- `chunks` - RAG knowledge base with 768-dim embeddings
- `chat_sessions` - User chat history persistence
- `chat_messages` - Individual messages with sources
- `quizzes` - Auto-generated quiz instances
- `quiz_questions` - Quiz question data with grading
- `study_guides` - Generated study materials
- `exam_papers` - Past papers archive
- `activity_log` - User activity tracking for progress
- `subject_progress` - Completion metrics per subject

**File Storage:**
- Local filesystem only (data ingestion scripts read from `data/` directory)
- No cloud file storage integration (S3, etc.)

**Caching:**
- None configured (could benefit from Redis for rate limiting)

## Authentication & Identity

**Auth Provider:**
- Supabase Auth (PostgreSQL-backed)
  - Implementation: OAuth + email/password via Supabase
  - RLS (Row-Level Security): Enabled on all tables
  - User isolation: `auth.users` foreign key on all user-specific data
  - Middleware: `src/middleware.ts` handles auth state for App Router
  - SSR support: @supabase/ssr with cookie-based auth

**Session Management:**
- Supabase auth sessions (cookie-based, secure HttpOnly)
- Chat sessions stored in `chat_sessions` table for persistence
- Anonymous access supported (no session creation for unauth users)

## Monitoring & Observability

**Error Tracking:**
- None configured (no Sentry, error reporting, etc.)

**Logs:**
- console.log/console.error only (no structured logging framework)
- Error messages logged to stderr in API routes
- Examples: Chat route logs to console with context (user ID, session ID, operation)

**Current gaps:**
- No production error reporting
- No performance monitoring
- No API analytics

## CI/CD & Deployment

**Hosting:**
- Vercel (indicated by .vercelignore, serverless function timeout settings)
- Edge function compatible (SSR with auth middleware)
- Maximum function duration: 60 seconds (set in `src/app/api/chat/route.ts`)

**CI Pipeline:**
- None detected (no GitHub Actions, GitLab CI, etc.)

**Database Migrations:**
- Manual SQL migrations in `supabase/` directory
- Migration files: `supabase/migrations/`, `supabase/schema.sql`
- No automated migration runner detected

## Environment Configuration

**Required env vars:**

**Public (NEXT_PUBLIC_):**
- `NEXT_PUBLIC_SUPABASE_URL` - Supabase instance URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` - Supabase public anonymous key

**Private (Server-side only):**
- `SUPABASE_SERVICE_ROLE_KEY` - For RAG retrieval (vector search)
- `GEMINI_API_KEY` - Google Gemini API key (required for Gemini provider)

**AI Provider config:**
- `AI_PROVIDER` - "gemini" (default) or "ollama"
- `GEMINI_MODEL` - Model ID (default: gemini-2.5-flash)
- `GEMINI_EMBED_MODEL` - Embedding model (default: gemini-embedding-001)
- `GEMINI_EMBED_DIMENSIONS` - Embedding vector size (default: 768, matches pgvector column)
- `OLLAMA_URL` - Ollama base URL (default: http://localhost:11434)
- `OLLAMA_MODEL` - Text generation model (default: gpt-oss:20b)
- `OLLAMA_EMBED_MODEL` - Embedding model (default: nomic-embed-text)

**Secrets location:**
- `.env.local` (local development, not committed)
- Vercel environment variables (production)
- `.gdrive-token.json` - Google Drive OAuth token (local development)

## Webhooks & Callbacks

**Incoming:**
- None detected

**Outgoing:**
- None detected

**OAuth Callbacks:**
- Supabase auth callback: `src/app/auth/callback/route.ts`
- Handles OAuth provider redirects (code exchange)

## RAG Pipeline Integration

**Vector Database:**
- Supabase pgvector for semantic search
- Match function: `match_chunks(query_embedding, match_threshold, match_count, filter_subject_id)`
- Called by: `src/lib/rag/retriever.ts` via RPC

**Embedding Pipeline:**
- Provider: Gemini or Ollama (configurable)
- Batch processing: Max 5 concurrent requests (rate limit protection)
- File: `src/lib/rag/embeddings.ts`

**Document Ingestion:**
- Script: `scripts/ingest.ts`
- Input formats:
  - Digital PDFs: pdfjs-dist extraction
  - Scanned PDFs: Gemini vision API extractions (pre-cached in `data/gemini-extractions/`)
  - Exam guides: Text files chunked by page ranges
- Chunking: Semantic chunker in `src/lib/rag/chunker.ts`
- Destination: Supabase `documents` + `chunks` tables

## Document Processing

**PDF Processing:**
- Digital PDFs: `pdfjs-dist` for text extraction
- Scanned PDFs: Gemini vision API via `src/lib/ai/pdf-extract.ts`
- OCR: `tesseract.js` (imported but usage not evident in main app, likely in ingestion)

**File Formats Supported:**
- PDF (digital and scanned)
- TXT (raw text files)

---

*Integration audit: 2026-04-11*
