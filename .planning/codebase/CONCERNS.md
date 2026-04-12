# Codebase Concerns

**Analysis Date:** 2026-04-11

## Tech Debt

**AI Provider Configuration Mismatch:**
- Issue: `.env.local.example` documents Ollama as default provider with outdated configuration, but actual code defaults to Gemini and expects `GEMINI_API_KEY`. The example shows `AI_PROVIDER=ollama` while production code requires Gemini setup.
- Files: `src/lib/ai/index.ts`, `.env.local.example`, `src/lib/ai/gemini.ts`, `src/lib/ai/ollama.ts`
- Impact: New developers will follow example env file and get runtime errors when Gemini API calls fail. Confusion between development (Ollama) and production (Gemini) setup paths.
- Fix approach: Synchronize `.env.local.example` to show `AI_PROVIDER=gemini` and remove Ollama defaults, or provide separate `.env.ollama.example` and `.env.gemini.example` with clear documentation of trade-offs.

**Supabase Client Creation Duplication:**
- Issue: Multiple files independently create Supabase clients with nearly identical logic. `src/lib/supabase/client.ts`, `src/lib/supabase/server.ts`, `src/middleware.ts`, and `src/lib/rag/retriever.ts` all call `createServerClient()` or `createBrowserClient()` directly. No centralized factory or consistent error handling around env var access.
- Files: `src/lib/supabase/client.ts`, `src/lib/supabase/server.ts`, `src/middleware.ts`, `src/lib/rag/retriever.ts`
- Impact: If Supabase credentials structure changes, updates must be replicated across 4+ locations. Risk of inconsistent setup (e.g., different middleware handling).
- Fix approach: Create `src/lib/supabase/factory.ts` to centralize client instantiation and env var validation. All callers import from factory, not directly from SSR library.

**Embedding Batch Size Hard-Coded:**
- Issue: `src/lib/rag/embeddings.ts` batches text embeddings in groups of 5 with an inline comment "avoid rate limits" but the batch size and delay are not configurable and not based on documented Gemini API limits.
- Files: `src/lib/rag/embeddings.ts`
- Impact: If Gemini rate limits change or if ingestion adds thousands of documents, the fixed batch size may cause failures or slow ingestion unnecessarily. No logging of batch progress or retry mechanism.
- Fix approach: Extract `EMBEDDING_BATCH_SIZE` and `EMBEDDING_BATCH_DELAY_MS` to `src/lib/constants.ts` with rationale. Add configurable exponential backoff on rate-limit (429) responses.

**Large Page Extraction Timeout Not Validated:**
- Issue: PDF extraction via Gemini (used by ingest.ts) reads full textbooks with no progress tracking and high risk of timeout. `src/lib/ai/pdf-extract.ts` has MAX_RETRIES=5 and RETRY_BACKOFF values but no validation that total timeout won't exceed serverless function limits.
- Files: `src/lib/ai/pdf-extract.ts`, `scripts/ingest.ts`
- Impact: Ingesting a large textbook (~500 pages) may timeout on Vercel (60s max) despite local retry logic. No visibility into which pages succeeded before failure.
- Fix approach: Add `onPageComplete` callback to track progress through textbook. Calculate estimated time to completion and warn if approaching timeout. Save partial results to DB to allow resumption.

## Known Bugs

**Subject Resolution Silently Fails in Chat:**
- Symptoms: When a user selects a subject in chat, if the slug cannot be resolved to a UUID (e.g., due to typo or deleted subject), the chat continues without RAG context filter but no error is shown to the user. Silent degradation.
- Files: `src/app/api/chat/route.ts` (line 26-28)
- Trigger: Chat request with unknown `subjectId` slug
- Workaround: Reload page to reset subject selection
- Fix: Return explicit 400 error if subjectId provided but unresolvable, or detect and inform UI of fallback behavior.

**Stream Persistence Race Condition:**
- Symptoms: When `/api/chat/route.ts` streams a response, the full response text is accumulated in memory (`fullResponseText`) and persisted only after streaming completes. If the client disconnects mid-stream, messages may be persisted with partial content or not at all.
- Files: `src/app/api/chat/route.ts` (line 64-104)
- Trigger: Network disconnect or client close during streaming
- Workaround: User sees "failed" but database may have partial state
- Fix: Persist messages in batches as stream chunks arrive, or implement transaction rollback on stream error.

**Quiz JSON Parsing Fragile:**
- Symptoms: Quiz generation expects JSON array from Gemini response but parsing strips markdown fences with regex and falls back to regex match of `[...]`. If Gemini responds with wrapped response or extra text, parsing fails silently with empty questions array.
- Files: `src/app/api/quiz/generate/route.ts` (lines 74-79)
- Trigger: Gemini model change or API behavior shift
- Workaround: Regenerate quiz
- Fix: Use robust JSON parser (e.g., JSONStream or explicit error logging), and validate structure before inserting to DB.

## Security Considerations

**RLS Bypass via Service Role Key:**
- Risk: `src/lib/rag/retriever.ts` and `scripts/ingest.ts` use `SUPABASE_SERVICE_ROLE_KEY` to bypass RLS for RAG retrieval. If this key is compromised, attacker can read all user quiz/chat data.
- Files: `src/lib/rag/retriever.ts`, `scripts/ingest.ts`, `src/lib/subjects.ts`
- Current mitigation: Service role key stored in Vercel secrets, not in client bundle. Key is never sent to browser.
- Recommendations: 
  - Rotate `SUPABASE_SERVICE_ROLE_KEY` immediately if ever committed to git or exposed
  - Restrict service role API token permissions in Supabase dashboard (disable insert/update if read-only for RAG)
  - Add audit logging to track service role key usage
  - Consider using Postgres row-level policies instead of service role bypass for subject-scoped RAG retrieval

**API Key Exposure in Error Messages:**
- Risk: `src/lib/ai/gemini.ts` and `src/lib/ai/pdf-extract.ts` throw errors if `GEMINI_API_KEY` is missing. Error messages are logged to console, which may be captured by error tracking services or visible in Vercel logs.
- Files: `src/lib/ai/gemini.ts` (lines 8-10), `src/lib/ai/pdf-extract.ts` (lines 62-64)
- Current mitigation: Key is not in error message itself, just notification that it's missing.
- Recommendations: Never log the actual key value. Use generic "Gemini API not configured" messages in production logs.

**Environment Variable Non-Validation:**
- Risk: Multiple files use `process.env.GEMINI_API_KEY!` with non-null assertion but no runtime check in some code paths. If env var is missing at runtime, crashes with cryptic message.
- Files: `src/lib/ai/pdf-extract.ts`, `src/lib/ai/gemini.ts`, `src/lib/supabase/server.ts`
- Current mitigation: Some files throw explicit errors (gemini.ts), others use `!` with hope (middleware.ts)
- Recommendations: Create `src/lib/env.ts` module that validates all required env vars at startup. Throw early with clear message if any are missing.

## Performance Bottlenecks

**Embedding Batch Latency:**
- Problem: During ingest, `embedTexts()` processes chunks in serial batches of 5 with 1-second delay between batches. For 10,000 chunks, this takes ~2000 seconds. No parallelization or concurrency control.
- Files: `src/lib/rag/embeddings.ts`
- Cause: Rate-limit avoidance coded conservatively without measuring actual Gemini limits.
- Improvement path: 
  - Measure Gemini API burst capacity (likely 10+ req/sec)
  - Implement token bucket or sliding window rate limiter
  - Allow concurrent requests up to limit (e.g., 10 in flight)
  - Estimate reduction: 2000s → ~200s for 10k chunks

**Vector Search Similarity Threshold Fixed:**
- Problem: `src/lib/rag/retriever.ts` uses hardcoded `match_threshold: 0.5` for all subjects. Physics may need higher precision (0.7) while humanities need broader recall (0.3). One size does not fit all.
- Files: `src/lib/rag/retriever.ts`
- Cause: Threshold not parameterized or subject-aware.
- Improvement path: Store `similarity_threshold` in subjects table or `SUBJECT_CURRICULUM_MAP`. Allow override via query param. Run A/B tests to optimize per-subject.

**Chat Message History Loaded All-at-Once:**
- Problem: `src/app/(authenticated)/chat/[sessionId]/page.tsx` fetches all messages for a session without pagination. If a student has 500+ messages, entire history loads and renders.
- Files: `src/app/(authenticated)/chat/[sessionId]/page.tsx` (lines 56-85)
- Cause: No pagination API in `/api/chat/sessions/{id}` route.
- Improvement path: Paginate messages (load 50 at a time), implement virtual scroll for UI, lazy-load older messages on scroll-up.

**Regex Chunking in Critical Path:**
- Problem: `src/lib/rag/chunker.ts` uses complex regex patterns to extract page markers and chapter headings for every ingest. For 100-page textbook with 10K chunks, regex scanning may be slow. Pattern is evaluated per-chunk without caching.
- Files: `src/lib/rag/chunker.ts`
- Cause: No pre-compiled regex or streaming parser.
- Improvement path: Pre-compile all regex patterns in module scope (already done). Consider streaming parser instead of scanning entire text multiple times.

## Fragile Areas

**RAG Prompt Engineering (799 lines):**
- Files: `src/lib/rag/prompts.ts`
- Why fragile: Single file controls chat, quiz, study guide, and grading prompts for all subjects. Changes to one subject's prompt can affect others. No A/B testing framework. If prompt quality degrades, hard to revert individual subjects.
- Safe modification: 
  - Before editing prompts, save current version and run integration tests
  - Test prompt changes on sample questions before deploying to production
  - Consider extracting subject-specific prompt overrides to separate file
  - Add version tracking to prompts (e.g., PROMPT_VERSION = "v1" with fallback to v0)
- Test coverage: Prompt tests exist (`src/lib/rag/__tests__/prompts.test.ts`) but only test structure, not actual AI output quality.

**Quiz Type Validation (206 lines):**
- Files: `src/lib/quiz-types.ts`, `src/lib/quiz-validator.ts`, `src/app/api/quiz/generate/route.ts`
- Why fragile: Quiz format selection logic (`calculateFormatCounts`) is spread across multiple files. If question types change, calculations must be updated everywhere. No single source of truth for valid question types.
- Safe modification:
  - All question type constants must be centralized in `src/lib/quiz-types.ts`
  - Never hardcode format percentages in components; always reference `calculateFormatCounts`
  - Add validation tests for all edge cases (e.g., count=1 with 30% MCQ minimum)
- Test coverage: Quiz type tests exist but don't cover all permutations of subject + count combinations.

**Chunk Metadata Extraction (282 lines):**
- Files: `src/lib/rag/chunker.ts`
- Why fragile: Page and chapter extraction from OCR text is complex. Patterns assume [صفحة N] format from Gemini PDF extractor. If OCR output changes format, all chunks lose metadata. No fallback to infer structure.
- Safe modification:
  - Add new page marker pattern formats before removing old ones
  - Test chunker against sample PDFs from each textbook before merging
  - If adding new format, keep all old patterns supported for backwards compatibility
- Test coverage: Good (328-line test file) but needs more scanned PDF edge cases.

**Subject Curriculum Map (799 lines):**
- Files: `src/lib/rag/prompts.ts` (embedded in file)
- Why fragile: `SUBJECT_CURRICULUM_MAP` is hardcoded with exam formats, textbook structures, and key topics for each subject. If curriculum is updated in Sudan, must manually edit this file. No external data source.
- Safe modification:
  - Extract to separate `src/lib/curriculum.ts` file
  - Consider loading from Supabase `subjects.curriculum_metadata` JSON column (future)
  - Validate schema with TypeScript interface to prevent typos
- Test coverage: No explicit tests for curriculum completeness; relies on subject-quality integration test.

## Scaling Limits

**Embedding Generation Throughput:**
- Current capacity: ~5 req/sec (batches of 5 with 1s delay)
- Limit: At 100 new documents/day, embedding completes in ~20s. At 1000 documents/day, ~200s, approaching typical CI/CD timeout.
- Scaling path: 
  - Increase batch size and parallelism (target: 100 req/sec with backoff)
  - Use Gemini batch API if available (async, lower cost)
  - Cache embeddings to avoid re-embedding identical chunks

**Supabase pgvector Query Latency:**
- Current capacity: Single `match_chunks()` RPC query on 10k chunks ~10-50ms depending on filter.
- Limit: With 1M chunks (100+ textbooks), vector search may exceed 100ms, slow chat responses.
- Scaling path:
  - Add vector index on `embeddings` column in chunks table
  - Shard chunks by subject (already partially done with filter)
  - Consider moving to dedicated vector DB (Weaviate, Pinecone) if >5M chunks

**Concurrent Chat/Quiz Requests:**
- Current capacity: Vercel Serverless Functions support ~200 concurrent connections (default).
- Limit: At peak (100 students studying simultaneously, 2 API calls each = 200 concurrent), may hit limit.
- Scaling path:
  - Monitor response times in production; add alerts if >50% concurrency
  - Batch quiz grading requests (async job queue)
  - Use edge functions for lightweight RAG retrieval (no AI generation)

## Dependencies at Risk

**Google Gemini API Hard Dependency:**
- Risk: All AI features (chat, quiz generation, grading, PDF extraction) depend on single Gemini API. If API rate limits spike or service degrades, entire app is blocked.
- Files: `src/lib/ai/gemini.ts`, `src/lib/ai/pdf-extract.ts`, `scripts/ingest.ts`
- Current fallback: Ollama provider exists but example config outdated; not tested in CI.
- Impact: Production app goes dark if Gemini API unavailable.
- Migration plan:
  - Keep Ollama implementation up-to-date and regularly tested
  - Add circuit breaker: if Gemini fails 3x, fall back to Ollama for degraded mode
  - Document offline-first mode (use pre-cached embeddings, static quiz templates)

**pdfjs-dist and tesseract.js (OCR):**
- Risk: Heavy JavaScript libraries for PDF parsing and OCR. If either library has security vulnerability, update required.
- Files: `package.json`, `scripts/ingest.ts`
- Current state: pdfjs-dist 4.0.379 (latest), but tesseract.js 7.0.0 last updated months ago.
- Impact: Known CVEs in old versions could expose server to attacks during PDF upload/processing.
- Recommendation: Add automated dependency auditing (npm audit in CI). Pin pdfjs-dist to latest. Evaluate tesseract.js for abandonment or switch to Gemini PDF vision (already in use).

**Next.js 14.2 App Router:**
- Risk: App Router still evolving; breaking changes possible in Next.js 15.
- Files: All `src/app/**/*.ts` and `src/app/layout.tsx`
- Current state: Pinned to 14.2.21, no migration plan documented.
- Impact: Will need migration work when Next.js 15 released.
- Recommendation: Plan Next.js 15 migration after it stabilizes (6-12 months). Test app on Next.js canary builds early.

## Missing Critical Features

**No User Input Validation on RAG Content:**
- Problem: Chat and quiz generation accept free-form `chapter` parameter from user without validation. No length limits or injection checks.
- Blocks: Cannot safely expose chatbot to untrusted users without sanitization.
- Fix: Add input validation to strip special chars, limit length (e.g., max 100 chars), reject obvious SQL/prompt-injection patterns.

**No Rate Limiting on API Endpoints:**
- Problem: `/api/chat`, `/api/quiz/generate`, `/api/quiz/submit` have no rate limiting. User can spam requests.
- Blocks: Cannot safely expose on public internet without DOS protection.
- Fix: Implement rate limiting (e.g., 10 req/min per user, 100 req/min per IP) using Vercel KV or Supabase with sliding window.

**No Audit Logging for User Actions:**
- Problem: No tracking of which user accessed which quiz/chat/guide. No logs of quiz scores, AI responses, or data exports.
- Blocks: Cannot meet data governance or debugging requirements.
- Fix: Log all chat messages, quiz results, and guide views to `audit_logs` table with user_id, timestamp, action, and data snapshot.

## Test Coverage Gaps

**Integration Test Exclusion:**
- What's not tested: Real Gemini API calls and Supabase operations are excluded from CI (file `vitest.config.ts` line 15: `exclude: [..., "src/__tests__/integration/**"]`).
- Files: `src/__tests__/integration/subject-quality.integration.test.ts`
- Risk: Integration tests exist but never run in CI. If DB schema changes or Supabase RLS breaks, only discovered in production.
- Priority: High - Re-enable integration tests in separate GitHub Actions job that runs on schedule (daily or on schema changes).

**API Route Error Handling Not Tested:**
- What's not tested: Error paths in API routes (Supabase connection failures, AI API timeouts, invalid inputs). Only happy paths have explicit test files.
- Files: `src/app/api/**/*.ts` (no `*.test.ts` files for these routes)
- Risk: Errors in production are uncaught or return 500 with no detail. No clarity on which scenarios trigger which errors.
- Priority: Medium - Add `src/app/api/__tests__/` directory with tests for key routes (chat, quiz/generate, quiz/submit). Mock Supabase and AI providers.

**RAG Retriever Quality Not Validated:**
- What's not tested: Whether vector search actually returns relevant chunks for real exam questions. Tests mock the RPC response but don't verify similarity is meaningful.
- Files: `src/lib/rag/__tests__/` (no test for retriever.ts)
- Risk: If embeddings degrade or vector search configuration breaks, chat quality suffers silently.
- Priority: Medium - Create `retriever.test.ts` with real sample chunks and queries. Assert that top result has >0.6 similarity and content matches query intent.

---

*Concerns audit: 2026-04-11*
