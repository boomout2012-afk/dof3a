# Codebase Structure

**Analysis Date:** 2026-04-11

## Directory Layout

```
dof3a/
├── src/
│   ├── app/                          # Next.js App Router (pages + API routes)
│   │   ├── layout.tsx                # Root layout (lang="ar", fonts, ThemeProvider)
│   │   ├── page.tsx                  # Landing page (unauthenticated)
│   │   ├── globals.css               # Tailwind + custom CSS
│   │   ├── (authenticated)/          # Grouped authenticated routes (RLS boundary)
│   │   │   ├── layout.tsx            # Auth wrapper (sidebar, nav, UserProfileProvider)
│   │   │   ├── dashboard/page.tsx    # Dashboard/home
│   │   │   ├── chat/
│   │   │   │   ├── page.tsx          # Chat sessions list
│   │   │   │   └── [sessionId]/page.tsx  # Individual session
│   │   │   ├── quiz/
│   │   │   │   ├── page.tsx          # Quiz list/create
│   │   │   │   └── [quizId]/
│   │   │   │       ├── page.tsx      # Quiz taker
│   │   │   │       └── results/page.tsx  # Quiz results
│   │   │   ├── guides/
│   │   │   │   ├── page.tsx          # Study guides list
│   │   │   │   └── [guideId]/page.tsx  # Guide viewer
│   │   │   ├── exams/page.tsx        # Past papers list
│   │   │   ├── progress/page.tsx     # Student progress dashboard
│   │   │   └── settings/page.tsx     # User settings
│   │   ├── auth/
│   │   │   ├── login/page.tsx        # Login form
│   │   │   ├── signup/page.tsx       # Signup form
│   │   │   └── callback/route.ts     # OAuth callback handler
│   │   ├── onboarding/page.tsx       # Academic path + subject selection
│   │   └── api/                      # API routes (server actions)
│   │       ├── chat/
│   │       │   ├── route.ts          # POST chat message → SSE stream
│   │       │   └── sessions/
│   │       │       ├── route.ts      # GET/POST chat sessions
│   │       │       └── [id]/route.ts # GET/DELETE single session
│   │       ├── quiz/
│   │       │   ├── generate/route.ts # POST generate new quiz
│   │       │   ├── [quizId]/route.ts # GET quiz by ID
│   │       │   ├── submit/route.ts   # POST submit answers → grade
│   │       │   ├── grade/route.ts    # Grade essay/calc questions
│   │       │   └── history/route.ts  # GET quiz history
│   │       ├── guides/
│   │       │   ├── route.ts          # GET/POST guides
│   │       │   └── [guideId]/route.ts # GET/DELETE guide
│   │       ├── guide/
│   │       │   └── generate/route.ts # POST generate study guide
│   │       ├── exams/route.ts        # GET past papers
│   │       ├── search/route.ts       # Search chunks (optional)
│   │       └── progress/route.ts     # GET/POST activity + progress
│   │
│   ├── components/                   # React components (feature-grouped)
│   │   ├── auth/                     # (empty, auth UI in pages)
│   │   ├── chat/
│   │   │   ├── ChatSessions.tsx      # Sessions sidebar
│   │   │   └── CitationCard.tsx      # Citation/source card
│   │   ├── dashboard/                # (empty, dashboard in page.tsx)
│   │   ├── exams/                    # (empty, exams in page.tsx)
│   │   ├── guides/                   # (empty, guides in page.tsx)
│   │   ├── quiz/
│   │   │   ├── QuestionRenderer.tsx  # Render MCQ/essay/calculation
│   │   │   └── QuestionResult.tsx    # Show result with feedback
│   │   ├── layout/                   # (empty, layout in app/(authenticated)/layout.tsx)
│   │   ├── ui/                       # (empty, using Tailwind + headless UI)
│   │   ├── ThemeToggle.tsx           # Dark/light mode toggle
│   │   ├── MathMarkdown.tsx          # KaTeX math renderer
│   │   ├── Confetti.tsx              # Celebration animation
│   │   └── illustrations.tsx         # SVG illustrations (hero, demo)
│   │
│   ├── contexts/
│   │   └── UserProfileContext.tsx    # User profile + subjects provider
│   │
│   ├── lib/                          # Shared utilities and abstractions
│   │   ├── supabase/
│   │   │   ├── client.ts             # Browser client (public anon key)
│   │   │   └── server.ts             # Server client (cookie management)
│   │   │
│   │   ├── ai/                       # AI provider abstraction
│   │   │   ├── types.ts              # AIProvider interface
│   │   │   ├── index.ts              # getProvider() factory
│   │   │   ├── gemini.ts             # Google Gemini implementation
│   │   │   ├── ollama.ts             # Ollama local model implementation
│   │   │   ├── pdf-extract.ts        # PDF text extraction
│   │   │   └── __tests__/            # AI provider tests
│   │   │
│   │   ├── rag/                      # RAG pipeline
│   │   │   ├── chain.ts              # ragChat() + ragChatStream() main flow
│   │   │   ├── retriever.ts          # Vector search via pgvector
│   │   │   ├── embeddings.ts         # embedText() + embedTexts()
│   │   │   ├── chunker.ts            # Document chunking logic
│   │   │   ├── prompts.ts            # System prompt templates
│   │   │   ├── prompts-i18n.ts       # I18n prompt variants
│   │   │   └── __tests__/            # RAG pipeline tests
│   │   │
│   │   ├── constants.ts              # Subject definitions, app config
│   │   ├── subjects.ts               # resolveSubjectId() slug→UUID lookup
│   │   ├── quiz-types.ts             # Quiz question type definitions
│   │   ├── quiz-validator.ts         # validateQuestions() function
│   │   ├── quiz-grading.ts           # Quiz grading logic
│   │   ├── math-normalizer.ts        # Math expression normalization for comparison
│   │   ├── utils.ts                  # Generic utilities
│   │   └── __tests__/                # Library tests
│   │
│   └── __tests__/                    # Integration tests
│       └── integration/              # Cross-layer integration tests
│
├── supabase/                         # Database
│   ├── schema.sql                    # Full schema (tables, RLS, indexes)
│   ├── migrations/                   # Migration history
│   ├── seed-exam-papers.sql          # Past papers data
│   ├── migration-progress.sql        # Progress table setup
│   ├── fix-match-chunks.sql          # pgvector RPC function
│   └── fix-database-health.sql       # Database cleanup/fixes
│
├── scripts/
│   └── ingest.ts                     # Data ingest script (run with `npm run ingest`)
│
├── public/                           # Static assets (favicons, logos)
│
├── data/                             # Seed/static data
│   ├── exam-papers.json              # Past papers manifest
│   ├── sudanexams/                   # Exam PDF files
│   └── evaluation/                   # Test data
│
├── .planning/
│   └── codebase/                     # Architecture/design docs (this dir)
│
├── .env.local.example                # Required env vars template
├── .env.local                        # Secret env vars (never committed)
├── .eslintrc.json                    # ESLint config
├── next.config.js                    # Next.js config
├── tailwind.config.ts                # Tailwind CSS config
├── tsconfig.json                     # TypeScript config
├── postcss.config.js                 # PostCSS config
├── package.json                      # Dependencies
├── package-lock.json                 # Lock file
└── README.md                         # Project README
```

## Directory Purposes

**`src/app/`**
- Purpose: Next.js App Router (pages and API routes)
- Contains: Page components, layout components, API route handlers
- Key pattern: App Router group `(authenticated)` creates RLS boundary (unauthenticated vs authenticated UI)

**`src/app/(authenticated)/`**
- Purpose: Grouped authenticated routes (requires login)
- Contains: Dashboard, chat, quiz, guides, exams, progress, settings
- Guard: `layout.tsx` wraps with `<UserProfileProvider>` and sidebar
- Redirect: Incomplete profiles redirected to /onboarding by context

**`src/app/api/`**
- Purpose: HTTP API routes for JSON and SSE responses
- Pattern: File-based routing (e.g., `api/chat/route.ts` → POST /api/chat)
- Auth: Each route checks `supabase.auth.getUser()`, returns 401 if missing

**`src/components/`**
- Purpose: React components organized by feature (not type)
- Pattern: Feature-grouped folders (chat/, quiz/, guides/) contain related components
- Current: Most feature UI lives in page components; component subdirs mostly empty except chat/ and quiz/
- Guidance: New feature components should go in feature folder, not at root

**`src/lib/rag/`**
- Purpose: Retrieval-Augmented Generation pipeline
- Core: `chain.ts` orchestrates retrieval → prompt → generation
- Usage: Called by `/api/chat`, `/api/quiz/generate`, `/api/guide/generate`
- Design: Pluggable AI provider, graceful degradation if no content

**`src/lib/ai/`**
- Purpose: AI provider abstraction (Gemini, Ollama, future others)
- Pattern: Strategy pattern with factory function `getProvider()`
- Interface: `AIProvider` with generateText(), generateTextStream(), generateJSON(), generateEmbedding()
- Extension: Add new provider → implement interface, register in index.ts switch

**`src/lib/supabase/`**
- Purpose: Supabase client factories
- Browser: `client.ts` - public anon key, used in client components
- Server: `server.ts` - manages cookies, used in API routes and server components
- Pattern: Create instance per request (not singleton) to isolate session state

**`src/contexts/`**
- Purpose: React Context providers for shared state
- Current: `UserProfileContext.tsx` provides user profile + subjects
- Usage: All authenticated routes access via `useProfile()` hook
- Guard: Hook throws if used outside provider (type safety)

**`src/__tests__/` and `src/lib/__tests__/`**
- Purpose: Unit and integration tests
- Pattern: Co-located test files alongside source (or separate `__tests__` folder)
- Tools: Vitest (configured in package.json)

**`supabase/`**
- Purpose: Database schema and migrations
- Schema: `schema.sql` defines all tables, RLS policies, indexes, RPC functions
- Migrations: Version history of schema changes
- Vector DB: pgvector extension for embedding search

**`scripts/ingest.ts`**
- Purpose: Data ingestion script to populate knowledge base
- Usage: `npx tsx scripts/ingest.ts` or `npm run ingest`
- Function: Reads PDFs, chunks text, generates embeddings, inserts into DB

**`data/`**
- Purpose: Static/seed data
- exam-papers.json: Manifest of past papers with metadata
- sudanexams/: PDF files for past exams
- evaluation/: Test questions and results for evaluation

## Key File Locations

**Entry Points:**

- **Landing Page:** `src/app/page.tsx` - Unauthenticated hero + demo
- **Auth Login:** `src/app/auth/login/page.tsx` - Supabase auth UI
- **Auth Signup:** `src/app/auth/signup/page.tsx` - Registration form
- **Callback Handler:** `src/app/auth/callback/route.ts` - OAuth code → session
- **Onboarding:** `src/app/onboarding/page.tsx` - Academic path selection
- **Dashboard:** `src/app/(authenticated)/dashboard/page.tsx` - Home for authenticated users

**Root Layouts:**

- **App Root:** `src/app/layout.tsx` - Language (ar), fonts (Cairo, Almarai), ThemeProvider
- **Auth Wrapper:** `src/app/(authenticated)/layout.tsx` - Sidebar, nav, UserProfileProvider

**Core Logic:**

- **RAG Chain:** `src/lib/rag/chain.ts` - ragChat() / ragChatStream()
- **Vector Search:** `src/lib/rag/retriever.ts` - retrieveRelevantChunks()
- **AI Providers:** `src/lib/ai/gemini.ts`, `src/lib/ai/ollama.ts` - Implementation
- **User Context:** `src/contexts/UserProfileContext.tsx` - Profile + subjects
- **Constants:** `src/lib/constants.ts` - SUBJECTS, AcademicPath types

**API Routes:**

- **Chat:** `src/app/api/chat/route.ts` - POST message → SSE stream
- **Quiz Generate:** `src/app/api/quiz/generate/route.ts` - POST generate questions
- **Quiz Submit:** `src/app/api/quiz/submit/route.ts` - POST answer submission
- **Guide Generate:** `src/app/api/guide/generate/route.ts` - POST generate guide
- **Progress:** `src/app/api/progress/route.ts` - GET activity log + stats

**Database:**

- **Schema:** `supabase/schema.sql` - All tables (profiles, chunks, chat_sessions, quizzes, guides, exams, activity_log)
- **RPC Functions:** `supabase/fix-match-chunks.sql` - match_chunks() vector search function
- **RLS Policies:** Defined inline in `schema.sql` (users can only access own data)

**Configuration:**

- **TypeScript:** `tsconfig.json` - Strict mode, path aliases (@/* → src/*)
- **Tailwind:** `tailwind.config.ts` - Dark theme, colors (sand, teal), animations
- **Next.js:** `next.config.js` - App Router only, no pages/ dir
- **ESLint:** `.eslintrc.json` - Next.js plugin config
- **Env:** `.env.local.example` - Template; `.env.local` has secrets (never committed)

## Naming Conventions

**Files:**

- Components: PascalCase (e.g., `UserProfile.tsx`, `ChatSessions.tsx`)
- Hooks: camelCase starting with `use` (e.g., `useProfile()`)
- Utilities: camelCase (e.g., `resolveSubjectId()`, `validateQuestions()`)
- API routes: lowercase with extension (e.g., `route.ts`)
- Pages: `page.tsx` (Next.js convention)
- Layouts: `layout.tsx` (Next.js convention)

**Directories:**

- Feature folders: lowercase plural (e.g., `chat/`, `quiz/`, `guides/`)
- Grouped routes: parentheses (e.g., `(authenticated)/`, `(public)/`)
- Internal structure: `__tests__/` for colocated tests, `__mocks__/` for test fixtures

**Database:**

- Tables: lowercase_with_underscores (e.g., `chat_sessions`, `chat_messages`, `quiz_questions`)
- Columns: lowercase_with_underscores (e.g., `user_id`, `created_at`, `max_score`)
- Relationships: {table}_id (e.g., `user_id`, `session_id`, `quiz_id`)

**TypeScript:**

- Types: PascalCase (e.g., `UserProfile`, `AcademicPath`, `RagResponse`)
- Enums: PascalCase (e.g., `QuestionType`)
- Interfaces: PascalCase, no `I` prefix (e.g., `UserProfile` not `IUserProfile`)
- Constants: UPPER_SNAKE_CASE (e.g., `SUBJECTS`, `DEFAULT_MAX_SCORE`)

**React/Client:**

- State: camelCase (e.g., `const [demoTab, setDemoTab] = useState()`)
- Event handlers: `handle{Action}` (e.g., `handleSubmit()`, `handleClick()`)
- Props: camelCase (e.g., `onClick`, `isLoading`, `onSuccess`)

## Where to Add New Code

**New Feature (e.g., new study tool):**

1. **UI:**
   - Create folder: `src/components/{feature}/` (e.g., `flashcards/`)
   - Component files: `src/components/{feature}/{Component}.tsx`
   - Page: `src/app/(authenticated)/{feature}/page.tsx`
   - Optional detail page: `src/app/(authenticated)/{feature}/[id]/page.tsx`

2. **API Endpoint:**
   - Create route: `src/app/api/{feature}/route.ts`
   - Handler: `export async function POST(req: NextRequest) { ... }`
   - If needs Supabase: `const supabase = createServerSupabaseClient()`
   - If needs RAG: `import { ragChat } from "@/lib/rag/chain"`

3. **Database:**
   - Add table to `supabase/schema.sql`
   - Add RLS policy (user isolation)
   - Create migration in `supabase/migrations/`
   - Run `npm run db:migrate` (or Supabase CLI)

4. **Tests:**
   - Unit: `src/lib/{feature}.test.ts` or `src/lib/__tests__/{feature}.test.ts`
   - Integration: `src/__tests__/integration/{feature}.test.ts`
   - Tools: Vitest (configured in package.json)

**New Component (within existing feature):**

- Location: `src/components/{feature}/{ComponentName}.tsx`
- Pattern: Functional component, "use client" if interactive
- Props: Typed with TypeScript interface
- Styling: Tailwind CSS classes
- Icons: Lucide React (`import { IconName } from "lucide-react"`)

**New Utility Function:**

- Small utility: `src/lib/utils.ts`
- Domain-specific: `src/lib/{domain}.ts` (e.g., `quiz-grading.ts`)
- Reusable validation: `src/lib/{domain}-validator.ts`
- Export: Named export (not default) for tree-shaking
- Type definitions: Include type signatures for params and return

**New AI Provider:**

1. Create: `src/lib/ai/{provider-name}.ts`
2. Implement: `class {Provider}Provider implements AIProvider { ... }`
3. Register: Add case to switch statement in `src/lib/ai/index.ts`
4. Test: Add to `src/lib/ai/__tests__/{provider-name}.test.ts`

## Special Directories

**`.next/`**
- Purpose: Next.js build output
- Generated: Yes (by `npm run build`)
- Committed: No (.gitignored)

**`node_modules/`**
- Purpose: NPM dependencies
- Generated: Yes (by `npm install`)
- Committed: No (.gitignored)

**`.planning/codebase/`**
- Purpose: Architecture and design documentation
- Generated: Yes (by GSD tools)
- Committed: Yes (checked in for team reference)

**`supabase/migrations/`**
- Purpose: SQL migration history
- Generated: Yes (by Supabase CLI `supabase migration new`)
- Committed: Yes (version control for schema)

**`public/`**
- Purpose: Static assets (favicons, SVGs, fonts not loaded via Google Fonts)
- Generated: No
- Committed: Yes

**`data/`**
- Purpose: Seed data, static reference files
- Generated: Partially (exam PDFs uploaded, JSON manifests created)
- Committed: Yes for metadata (.json), optional for large files (PDFs)

---

*Structure analysis: 2026-04-11*
