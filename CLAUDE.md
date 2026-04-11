<!-- GSD:project-start source:PROJECT.md -->
## Project

**Dof3a (دفعة)**

AI-powered study helper for Sudanese Year 12 Certificate students (الشهادة السودانية). Provides subject-aware chat with RAG-backed answers, auto-generated quizzes, study guides, and past exam papers — all bilingual (Arabic primary, English secondary) with an RTL-first dark-themed UI.

**Core Value:** Students get accurate, curriculum-aligned answers to their study questions — powered by RAG over ingested course materials, not generic AI hallucinations.

### Constraints

- **Tech stack**: Next.js 14 App Router, TypeScript, Tailwind, Supabase — no changes
- **Budget**: Free launch, no paid services beyond existing Gemini API + Supabase free tier
- **Usage limits**: Must be tunable without redeployment (Supabase config table)
- **Security**: Must address all confirmed audit findings before launch
- **RTL**: Arabic-first, all new UI must respect RTL layout
<!-- GSD:project-end -->

<!-- GSD:stack-start source:codebase/STACK.md -->
## Technology Stack

## Languages
- TypeScript 5.7+ - All application code (strict mode enabled)
- JavaScript - Configuration files (next.config.js, postcss.config.js, tailwind.config.ts)
- SQL - Database schemas and migrations
## Runtime
- Node.js (no specific version locked, uses npmrc defaults)
- npm 10+ (based on package-lock.json)
- Lockfile: `package-lock.json` (present)
## Frameworks
- Next.js 14.2.21 - App Router framework (App Router only, no pages/ directory)
- React 18.3.1 - UI rendering engine
- Tailwind CSS 3.4.16 - Utility-first styling
- tailwindcss-animate 1.0.7 - Animation utilities
- class-variance-authority 0.7.1 - Variant-based component styling
- clsx 2.1.1 - Conditional className utility
- react-markdown 9.0.1 - Markdown rendering for study materials
- remark-gfm 4.0.1 - GitHub Flavored Markdown support
- remark-math 6.0.0 - LaTeX math expression support
- rehype-katex 7.0.1 - KaTeX rendering for math
- KaTeX 0.16.42 - Mathematical typesetting
- Vitest 4.1.2 - Unit test runner
- tsx 4.19.0 - TypeScript execution for scripts
- PostCSS 8.4.49 - CSS transformation pipeline
- Autoprefixer 10.4.20 - CSS vendor prefix insertion
- ESLint 8.57.1 - Code linting (Next.js config)
- eslint-config-next 14.2.21 - Next.js ESLint rules
## Key Dependencies
- @supabase/supabase-js 2.47.0 - PostgreSQL database and auth SDK
- @supabase/ssr 0.5.0 - Server-side rendering support for Supabase auth
- googleapis 171.4.0 - Google APIs client (for Gemini integration)
- pdf-parse 2.4.5 - PDF text extraction (for digital PDFs)
- pdfjs-dist 4.0.379 - PDF.js library for rendering PDF pages
- tesseract.js 7.0.0 - OCR (Optical Character Recognition) for scanned documents
- pg 8.20.0 - PostgreSQL client for direct queries
- lucide-react 0.468.0 - Icon library
- next-themes 0.4.6 - Theme management (dark/light mode)
- canvas-confetti 1.9.4 - Confetti animation effect
- cheerio 1.2.0 - DOM manipulation for HTML parsing
- dotenv 17.3.1 - Environment variable loading
- open 11.0.0 - Open URLs in browser
## Configuration
- Configured via `.env.local` (not committed)
- Reference template: `.env.local.example`
- Key public vars prefixed with `NEXT_PUBLIC_` (safe for client-side)
- next.config.js - Next.js configuration (minimal, reactStrictMode enabled)
- tailwind.config.ts - Custom theme extension with RTL support, animations, custom colors
- tsconfig.json - TypeScript strict mode, path aliases (@/* → ./src/*)
- postcss.config.js - PostCSS + Tailwind + Autoprefixer pipeline
- .eslintrc.json - ESLint using Next.js core-web-vitals config
## Platform Requirements
- Node.js runtime
- npm for package management
- TypeScript 5.7+
- Deployment target: Vercel (indicated by .vercelignore and serverless function handling in `src/app/api/chat/route.ts`)
- Edge function compatible (SSR required for Supabase auth)
<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->
## Conventions

## Naming Patterns
- PascalCase for React components: `ChatSessions.tsx`, `QuestionRenderer.tsx`
- camelCase for utility files: `chunker.ts`, `subjects.ts`, `constants.ts`
- kebab-case for directories organizing features: `src/components/chat/`, `src/components/quiz/`
- API routes follow file structure: `src/app/api/chat/route.ts`, `src/app/api/quiz/generate/route.ts`
- camelCase for all functions: `resolveSubjectId()`, `getAllSubjects()`, `chunkDocument()`, `ragChatStream()`
- Prefix internal/private functions conceptually with context: `createServiceClient()`, `extractPageMarkers()`
- Async functions follow camelCase: `fetchSessions()`, `handleDelete()`, `getSubjectsFromDB()`
- camelCase for all variables: `cachedSubjects`, `activeSessionId`, `fullResponseText`, `overlapSize`
- UPPER_SNAKE_CASE for module-level constants: `DEFAULT_OPTIONS`, `SUBJECTS`, `OCR_PAGE_MARKER`, `SENTENCE_BOUNDARY`
- Const for constant objects at module level: `const SLUG_TO_NAME_EN`, `const DEFAULT_MAX_SCORE`
- PascalCase for all types and interfaces: `SubjectRecord`, `ChatMessage`, `Chunk`, `ChunkMetadata`, `ChatSessionsProps`
- Suffix component prop interfaces with `Props`: `ChatSessionsProps`, `QuestionRendererProps`
- Use `type` for unions/aliases: `export type QuestionType = "mcq" | "short_answer" | "essay" | "calculation"`
- Use `interface` for object shapes when extensibility matters: `export interface Chunk { content: string; metadata: ChunkMetadata; }`
## Code Style
- ESLint with Next.js core-web-vitals config (`extends: "next/core-web-vitals"`)
- 2-space indentation (standard TypeScript/JavaScript)
- Semicolons required
- No Prettier config — relies on ESLint's suggestions
- Config: `.eslintrc.json` with `extends: "next/core-web-vitals"`
- Run: `npm run lint`
- Key rules enforced by Next.js ESLint config: unused vars, no explicit `any`, React best practices
## Import Organization
- `@/*` maps to `./src/*` (defined in `tsconfig.json`)
- All internal imports use `@/` prefix: `@/lib/`, `@/components/`, `@/app/`
- Never use relative `../` paths — use aliases instead
- Not actively used; components are imported directly
- Some lib modules export multiple functions (e.g., `@/lib/rag/chunker` exports `chunkDocument`, `Chunk`, `ChunkMetadata`)
## Error Handling
- Throw `Error` with descriptive message: `throw new Error("Failed to fetch subjects: ${error.message}")`
- Log with bracket context in console.error: `console.error("[chat] Failed to auto-create session:", error.message)`
- Bracket context includes feature name (kebab or camelCase): `[ChatSessions]`, `[chat/sessions]`, `[quiz-validator]`
- API routes return error JSON: `return NextResponse.json({ error: "..." }, { status: 400 })`
- Non-critical failures may log but continue (e.g., session persistence in chat — don't break UX)
- Try-catch wraps async operations; errors logged, UI continues where safe
- Database persistence failures don't break chat streaming — graceful degradation
- Unknown subject slugs don't fail the entire request — continue with generic chat
- Missing env vars throw immediately (fail fast for configuration issues)
## Logging
- Use `console.error()` for errors
- Use `console.log()` rarely — only for critical debug info
- Always include context bracket: `console.error("[feature] message:", details)`
- Include key identifiers in error logs: user ID, session ID, subject ID where relevant
- Example: `console.error("[chat] persist user-msg failed | user=${user.id} session=${activeSessionId} code=${userMsgError.code} msg=${userMsgError.message}")`
## Comments
- Document complex regex patterns: `// OCR-style: [صفحة 5] or [صفحة ٥]`
- Explain business logic that isn't obvious: `// Resolve subject slug → UUID if provided`
- Mark implementation notes: `// On Vercel serverless, the function is killed after controller.close(), so all DB writes must complete before we close.`
- Section headers using dashes: `// --- Auth + session setup ---`, `// --- Page marker patterns ---`
- Used for public function signatures and complex types
- Example from `chunker.ts`:
- Document type properties: `/** Target chunk size in characters. Default: 1000 */`
- Include defaults and value ranges in JSDoc
## Function Design
- Use destructuring for object parameters: `{ message, subjectId, chatHistory, sessionId } = await req.json()`
- Accept options objects for configurable behavior: `chunkDocument(text, { targetSize: 400, maxSize: 500 })`
- Optional parameters marked with `?` in interfaces
- Be explicit: return structured objects, not bare values when context matters
- Use discriminated unions for multiple return types: `{ cleaned: string; markers: PageAnnotation[] }`
- Async functions always return Promises: `async function getAllSubjects(): Promise<SubjectRecord[]>`
## Module Design
- Named exports for functions and types (preferred): `export function resolveSubjectId()`, `export interface SubjectRecord`
- Default exports only for React page components and layout components (Next.js pattern)
- Group related exports together
- Lib modules typically export main function plus supporting types
- Example: `chunker.ts` exports `chunkDocument()`, `Chunk`, `ChunkMetadata`, `ChunkOptions`
- Encourages imports like `import { chunkDocument, Chunk } from "@/lib/rag/chunker"`
- Group related functionality: all RAG logic under `src/lib/rag/`, all chat components under `src/components/chat/`
- Use section comments (`// --- Section Name ---`) to organize module internals
- Place types first, then implementation, then tests
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->
## Architecture

## Pattern Overview
- Client-server split enforced via "use client" / server components
- RAG (Retrieval-Augmented Generation) pipeline for AI-powered responses
- Pluggable AI provider pattern (Gemini/Ollama)
- Streaming SSE for chat responses (no polling)
- Supabase for auth, database, and vector search
- RTL-first (Arabic) design with bilingual support
## Layers
- Purpose: Client and server components, pages, layouts, interactive UI
- Location: `src/app/`, `src/components/`
- Contains: Next.js App Router pages (`page.tsx`), layouts, API routes, React client/server components
- Depends on: Supabase client (`@/lib/supabase/client`), contexts (`@/contexts/`)
- Used by: Browser clients (landing, auth, dashboard) and API consumers (mobile apps, third-party integrations)
- Purpose: HTTP endpoints for chat, quiz generation, progress tracking, guides
- Location: `src/app/api/`
- Contains: POST/GET handlers returning JSON or SSE streams
- Depends on: RAG chain (`@/lib/rag/chain`), Supabase server client, AI provider
- Used by: Frontend, external clients
- Purpose: Query embeddings, retrieve relevant documents, inject context into prompts
- Location: `src/lib/rag/`
- Contains:
- Depends on: AI provider (for embeddings), Supabase (vector DB)
- Used by: Chat API route, quiz/guide generation routes
- Purpose: Unified interface for text generation, streaming, embeddings
- Location: `src/lib/ai/`
- Contains:
- Depends on: External APIs (Gemini, Ollama)
- Used by: RAG chain, quiz/guide generation, all AI-dependent routes
- Purpose: Authentication, storage (PostgreSQL), vector search (pgvector)
- Location: `supabase/` (schema, migrations), clients in `src/lib/supabase/`
- Contains:
- Depends on: Supabase SDK
- Used by: All layers needing auth or data persistence
- Purpose: Shared user profile and subject context
- Location: `src/contexts/UserProfileContext.tsx`
- Contains: User profile, academic path, selected subjects, language preference
- Pattern: React Context + useProfile hook (replaces Redux/Zustand)
- Used by: Authenticated layout and child routes
- Purpose: Subject definitions, type definitions, validation helpers
- Location: `src/lib/`
- Key files:
## Data Flow
## Key Abstractions
- Purpose: Decouple AI implementation from consumers
- Examples: `src/lib/ai/gemini.ts`, `src/lib/ai/ollama.ts`
- Pattern: Interface contract + factory (getProvider())
- Flexibility: Swap Gemini ↔ Ollama via `AI_PROVIDER` env var, add new providers without touching RAG code
- Purpose: Encapsulate retrieval → prompt → generation pipeline
- Examples: `src/lib/rag/chain.ts` exports `ragChat()` and `ragChatStream()`
- Pattern: Async/streaming generator pattern
- Used by: `/api/chat`, `/api/quiz/generate`, `/api/guide/generate`
- Purpose: Share user profile across authenticated routes without prop drilling
- Pattern: React Context + useProfile hook guard
- Data: academicPath, selectedSubjects, languagePreference
- Safety: Hook throws if used outside provider, guards onboarding redirect
- Purpose: Allow API and UI to use either subject slug ("math") or UUID
- Examples: `src/lib/subjects.ts` / `resolveSubjectId()`
- Pattern: Memoization + lazy lookup (prevents repeated DB queries)
- Used by: RAG retriever, quiz gen, progress tracking
## Entry Points
- Location: `src/app/page.tsx`
- Triggers: Browser visits `/`
- Responsibilities: Hero section, feature demo tabs, CTA to signup
- Location: `src/app/auth/login/page.tsx`, `src/app/auth/signup/page.tsx`
- Triggers: User clicks login/signup links
- Responsibilities: Supabase auth UI, OAuth redirect to `/auth/callback`
- Next: `/auth/callback/route.ts` handles auth code → session exchange
- Location: `src/app/onboarding/page.tsx`
- Triggers: User authenticated but `selected_subjects` is empty
- Responsibilities: Academic path selection (sciences/arts), subject selection
- Protection: `UserProfileContext` redirects incomplete profiles to /onboarding
- Next: Redirect to `/dashboard` after selection
- Location: `src/app/(authenticated)/layout.tsx`
- Triggers: Access to /dashboard, /chat, /quiz, etc.
- Responsibilities: Sidebar nav, user menu, theme toggle, session management
- Guards: Wraps all authenticated routes
- Provider: `<UserProfileProvider>` injects useProfile context
- Location: `src/app/(authenticated)/dashboard/page.tsx`
- Triggers: Authenticated user lands on `/dashboard`
- Responsibilities: Quick stats, recent activity, subject cards
- Location: `src/app/(authenticated)/chat/[sessionId]/page.tsx`
- Triggers: User clicks a saved chat or creates new via `/chat`
- Responsibilities: Message history, input box, streaming AI response, citations
- API: Calls `POST /api/chat` with SSE streaming
- Location: `src/app/(authenticated)/quiz/[quizId]/page.tsx`
- Triggers: User starts a quiz from `/quiz`
- Responsibilities: Question rendering, MCQ/essay/calculation handlers, answer submission
- API: `POST /api/quiz/submit` to grade answers
## Error Handling
## Cross-Cutting Concerns
- User ID, session ID, error codes, messages (examples: `[chat]`, `[UserProfile]`)
- No PII in logs (password, auth tokens)
- `SUBJECTS` constant for subject validation
- `validateQuestions()` for quiz format
- Supabase RLS enforces user isolation (database-level)
- Browser client uses public anon key
- Server routes use server client (cookie management)
- OAuth providers: configured in Supabase dashboard
- Session stored in httpOnly cookies
- Arabic as primary, English secondary
- Language detection: prompt regex tests for Latin characters (English)
- Fallback: `language_preference` from user profile
- Subject names: `nameAr` + `nameEn` in schema
- Content: AI generates responses in detected language
- Server-Sent Events: `text/event-stream` MIME type
- Data format: `data: {JSON}\n\n` for each chunk
- Blocks: `session`, `sources`, `text`, `persist`, `done`
- Client: EventSource listener reconstructs stream in real-time
<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->
## Project Skills

No project skills found. Add skills to any of: `.claude/skills/`, `.agents/skills/`, `.cursor/skills/`, or `.github/skills/` with a `SKILL.md` index file.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->
## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->



<!-- GSD:profile-start -->
## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
