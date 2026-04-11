# Architecture

**Analysis Date:** 2026-04-11

## Pattern Overview

**Overall:** Next.js 14 App Router with layered separation of concerns (UI/API/RAG/Data)

**Key Characteristics:**
- Client-server split enforced via "use client" / server components
- RAG (Retrieval-Augmented Generation) pipeline for AI-powered responses
- Pluggable AI provider pattern (Gemini/Ollama)
- Streaming SSE for chat responses (no polling)
- Supabase for auth, database, and vector search
- RTL-first (Arabic) design with bilingual support

## Layers

**Presentation Layer (Next.js App Router + React):**
- Purpose: Client and server components, pages, layouts, interactive UI
- Location: `src/app/`, `src/components/`
- Contains: Next.js App Router pages (`page.tsx`), layouts, API routes, React client/server components
- Depends on: Supabase client (`@/lib/supabase/client`), contexts (`@/contexts/`)
- Used by: Browser clients (landing, auth, dashboard) and API consumers (mobile apps, third-party integrations)

**API/Route Layer (Next.js App Router `/api` routes):**
- Purpose: HTTP endpoints for chat, quiz generation, progress tracking, guides
- Location: `src/app/api/`
- Contains: POST/GET handlers returning JSON or SSE streams
- Depends on: RAG chain (`@/lib/rag/chain`), Supabase server client, AI provider
- Used by: Frontend, external clients

**RAG Pipeline (Retrieval-Augmented Generation):**
- Purpose: Query embeddings, retrieve relevant documents, inject context into prompts
- Location: `src/lib/rag/`
- Contains:
  - `retriever.ts` - Vector similarity search via Supabase `match_chunks()` RPC
  - `chain.ts` - Main RAG flow: retrieve → build prompt → stream/generate response
  - `embeddings.ts` - Text embedding wrapper
  - `prompts.ts` / `prompts-i18n.ts` - System prompt templates (Arabic/English)
  - `chunker.ts` - Document text chunking for ingest
- Depends on: AI provider (for embeddings), Supabase (vector DB)
- Used by: Chat API route, quiz/guide generation routes

**AI Provider Abstraction:**
- Purpose: Unified interface for text generation, streaming, embeddings
- Location: `src/lib/ai/`
- Contains:
  - `types.ts` - `AIProvider` interface contract
  - `index.ts` - Factory pattern, singleton management (`getProvider()`)
  - `gemini.ts` - Google Gemini implementation (streaming, JSON, embeddings)
  - `ollama.ts` - Ollama local model support
- Depends on: External APIs (Gemini, Ollama)
- Used by: RAG chain, quiz/guide generation, all AI-dependent routes

**Data Layer (Supabase):**
- Purpose: Authentication, storage (PostgreSQL), vector search (pgvector)
- Location: `supabase/` (schema, migrations), clients in `src/lib/supabase/`
- Contains:
  - `client.ts` - Browser client (public anon key)
  - `server.ts` - Server client (with cookie management)
  - Database: users → profiles → subjects → documents → chunks (with vectors)
- Depends on: Supabase SDK
- Used by: All layers needing auth or data persistence

**State Management:**
- Purpose: Shared user profile and subject context
- Location: `src/contexts/UserProfileContext.tsx`
- Contains: User profile, academic path, selected subjects, language preference
- Pattern: React Context + useProfile hook (replaces Redux/Zustand)
- Used by: Authenticated layout and child routes

**Constants & Utilities:**
- Purpose: Subject definitions, type definitions, validation helpers
- Location: `src/lib/`
- Key files:
  - `constants.ts` - Subject list, academic paths
  - `quiz-types.ts` - Quiz question type definitions
  - `quiz-validator.ts` - Question validation
  - `quiz-grading.ts` - Quiz grading logic
  - `subjects.ts` - Subject resolver (slug ↔ UUID)

## Data Flow

**Chat Flow (Student asks question):**

1. Client sends message via `POST /api/chat` with message, subjectId, chatHistory
2. Server auth check → Supabase auth.getUser()
3. Auto-create chat_session if user authenticated
4. RAG chain: retrieve relevant chunks via pgvector search
5. Build prompt: inject chunks + chat history into system prompt
6. Stream response from AI provider (SSE event-stream)
7. Accumulate full response text
8. Persist chat_messages + session timestamp to DB
9. Send persist status + close stream

**Quiz Generation Flow:**

1. Client requests `POST /api/quiz/generate` with subjectId, count, chapter
2. Resolve subject slug → UUID
3. Retrieve RAG context (8 chunks)
4. Build quiz generation prompt with question type constraints
5. AI generates JSON array of questions
6. Parse & validate questions
7. Create quiz record + quiz_questions records
8. Return quiz ID to client

**Vector Embedding & Search Flow:**

1. During data ingest: PDF/document chunks created
2. Chunks embedded via `embedText()` (calls AI provider)
3. Embeddings stored in `chunks.embedding` (768-dim vector)
4. On search: user query embedded, pgvector cosine similarity search via `match_chunks()` RPC
5. Top-K results returned with similarity scores

## Key Abstractions

**AIProvider (Strategy Pattern):**
- Purpose: Decouple AI implementation from consumers
- Examples: `src/lib/ai/gemini.ts`, `src/lib/ai/ollama.ts`
- Pattern: Interface contract + factory (getProvider())
- Flexibility: Swap Gemini ↔ Ollama via `AI_PROVIDER` env var, add new providers without touching RAG code

**RagChat & RagChatStream:**
- Purpose: Encapsulate retrieval → prompt → generation pipeline
- Examples: `src/lib/rag/chain.ts` exports `ragChat()` and `ragChatStream()`
- Pattern: Async/streaming generator pattern
- Used by: `/api/chat`, `/api/quiz/generate`, `/api/guide/generate`

**UserProfileContext:**
- Purpose: Share user profile across authenticated routes without prop drilling
- Pattern: React Context + useProfile hook guard
- Data: academicPath, selectedSubjects, languagePreference
- Safety: Hook throws if used outside provider, guards onboarding redirect

**Subject Resolver:**
- Purpose: Allow API and UI to use either subject slug ("math") or UUID
- Examples: `src/lib/subjects.ts` / `resolveSubjectId()`
- Pattern: Memoization + lazy lookup (prevents repeated DB queries)
- Used by: RAG retriever, quiz gen, progress tracking

## Entry Points

**Landing Page (Unauthenticated):**
- Location: `src/app/page.tsx`
- Triggers: Browser visits `/`
- Responsibilities: Hero section, feature demo tabs, CTA to signup

**Authentication Flow:**
- Location: `src/app/auth/login/page.tsx`, `src/app/auth/signup/page.tsx`
- Triggers: User clicks login/signup links
- Responsibilities: Supabase auth UI, OAuth redirect to `/auth/callback`
- Next: `/auth/callback/route.ts` handles auth code → session exchange

**Onboarding (New Users):**
- Location: `src/app/onboarding/page.tsx`
- Triggers: User authenticated but `selected_subjects` is empty
- Responsibilities: Academic path selection (sciences/arts), subject selection
- Protection: `UserProfileContext` redirects incomplete profiles to /onboarding
- Next: Redirect to `/dashboard` after selection

**Authenticated Layout Wrapper:**
- Location: `src/app/(authenticated)/layout.tsx`
- Triggers: Access to /dashboard, /chat, /quiz, etc.
- Responsibilities: Sidebar nav, user menu, theme toggle, session management
- Guards: Wraps all authenticated routes
- Provider: `<UserProfileProvider>` injects useProfile context

**Dashboard (Home):**
- Location: `src/app/(authenticated)/dashboard/page.tsx`
- Triggers: Authenticated user lands on `/dashboard`
- Responsibilities: Quick stats, recent activity, subject cards

**Chat Session:**
- Location: `src/app/(authenticated)/chat/[sessionId]/page.tsx`
- Triggers: User clicks a saved chat or creates new via `/chat`
- Responsibilities: Message history, input box, streaming AI response, citations
- API: Calls `POST /api/chat` with SSE streaming

**Quiz Page:**
- Location: `src/app/(authenticated)/quiz/[quizId]/page.tsx`
- Triggers: User starts a quiz from `/quiz`
- Responsibilities: Question rendering, MCQ/essay/calculation handlers, answer submission
- API: `POST /api/quiz/submit` to grade answers

## Error Handling

**Strategy:** Graceful degradation with fallback UI and logging

**Patterns:**

1. **Auth Errors (401/403):**
   - API routes check `supabase.auth.getUser()`
   - Missing user → return `{ error: "Unauthorized" }` with 401 status
   - Client: redirect to /auth/login (handled by middleware or UI logic)

2. **Data Retrieval Errors:**
   - RAG retrieval failures: caught in `ragChatStream()`, continue without context (graceful)
   - Missing subject: log warning, don't fail chat (subject-agnostic fallback)
   - Example: `src/app/api/chat/route.ts` line 72-76

3. **AI Provider Errors:**
   - `getProvider()` throws on unknown `AI_PROVIDER` env var (fail-fast)
   - Streaming errors: catch in ReadableStream start(), return error response (500)
   - Example: `src/app/api/chat/route.ts` line 177-186

4. **Database Errors:**
   - Insert/update errors logged but don't block stream close
   - Persistence failures don't break chat UX (separate console logs)
   - Example: `src/app/api/chat/route.ts` line 105-157

5. **Validation Errors:**
   - Quiz generation: parse failures, fallback to raw text → regex extraction
   - Missing required params: return 400 with clear error message
   - Example: `src/app/api/quiz/generate/route.ts` line 22-29

## Cross-Cutting Concerns

**Logging:** console.error/warn in routes and lib functions. Structured logs include context:
- User ID, session ID, error codes, messages (examples: `[chat]`, `[UserProfile]`)
- No PII in logs (password, auth tokens)

**Validation:** Type-safe via TypeScript + explicit guards:
- `SUBJECTS` constant for subject validation
- `validateQuestions()` for quiz format
- Supabase RLS enforces user isolation (database-level)

**Authentication:** Supabase Auth via server/client SDK:
- Browser client uses public anon key
- Server routes use server client (cookie management)
- OAuth providers: configured in Supabase dashboard
- Session stored in httpOnly cookies

**Bilingual Support:**
- Arabic as primary, English secondary
- Language detection: prompt regex tests for Latin characters (English)
- Fallback: `language_preference` from user profile
- Subject names: `nameAr` + `nameEn` in schema
- Content: AI generates responses in detected language

**Streaming (Chat SSE):**
- Server-Sent Events: `text/event-stream` MIME type
- Data format: `data: {JSON}\n\n` for each chunk
- Blocks: `session`, `sources`, `text`, `persist`, `done`
- Client: EventSource listener reconstructs stream in real-time

---

*Architecture analysis: 2026-04-11*
