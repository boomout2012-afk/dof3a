# Knowledge

<!-- Append-only register of project-specific rules, patterns, and lessons learned.
     Read this at the start of every unit. Append when you discover something non-obvious. -->

## K001 — Provider `this` binding in Promise.all
When calling `getProvider().generateEmbedding(t)` inside a `Promise.all` map, call it as a method on the provider instance — do NOT destructure or store a reference to the method, which loses `this` binding. Pattern: `texts.map(t => getProvider().generateEmbedding(t))`.

## K002 — Stream yield shape is `{ text: () => string }` (callable)
The chat API route calls `chunk.text()` on each yielded value from the streaming response. The AIProvider.generateTextStream must yield objects with a `text()` method, not plain `{ text: string }` properties. This is a hard contract — changing it breaks the `/api/chat` streaming endpoint.

## K003 — `rg` (ripgrep) on Windows may warn about README
Running `npx rg` on Windows in this project may print "README.md already exists. run with -f to overwrite" — this is an npm postinstall artifact, not a real ripgrep warning. Ignore it when checking exit codes.

## K004 — chunkDocument() signature takes ChunkOptions, not external metadata
As of S02, `chunkDocument(text, options?)` accepts a `ChunkOptions` object for sizing control (`minChunkSize`, `maxChunkSize`, `overlapSize`). Chapter and page metadata are auto-detected from marker patterns in the text. Do NOT pass external chapter/page metadata — the chunker extracts them itself.

## K005 — tsc --noEmit fails on stale .next/types/ cache
`npx tsc --noEmit` may report TS6053 "file not found" errors for `.next/types/app/**` files when the `.next` build cache is stale. These are NOT real type errors — `npm run build` runs its own type checking and is the authoritative check. Use `npm run build` as the definitive type verification.

## K006 — pdfjs-dist requires dynamic import in tsx scripts
`pdfjs-dist/legacy/build/pdf.mjs` uses top-level await which fails under tsx's esbuild CJS transform. Use `await import("pdfjs-dist/legacy/build/pdf.mjs")` dynamically at call time instead of a static `import` at module top. The old `ingest.mjs` worked because plain Node runs `.mjs` natively as ESM.

## K007 — Next.js route group layout must split provider from consumer
When using a React context provider in a Next.js `(routeGroup)/layout.tsx`, the layout component itself cannot call `useContext` for the provider it renders. Split into an outer shell component (renders `<Provider>{children}</Provider>`) and an inner component (calls `useHook()` and renders conditional UI like loading spinners). Without the split, React throws "hook called outside provider" because the layout's render tree doesn't include itself inside the provider.

## K008 — Auth-optional endpoint pattern
For AI features with optional accounts, the pattern is: check auth status, generate AI content regardless, persist to DB only if authenticated. This lets unauthenticated users get full functionality while authenticated users accumulate history and progress. Applied consistently across chat, quiz, and guide endpoints.

## K009 — parseGradingResponse negative-before-positive sentiment order
When parsing AI grading feedback for score extraction, check negative sentiment markers (خطأ, غير صحيح) before positive markers (صحيح, ممتاز, أحسنت). Arabic positive markers can appear as substrings in negative phrases — e.g. "غير صحيح" (incorrect) contains "صحيح" (correct). The priority chain is: explicit score pattern → negative sentiment → partial sentiment → positive sentiment → conservative 0 fallback.

## K010 — DEFAULT_MAX_SCORE map lives in API route, not quiz-types.ts
Per-question-type max scores (mcq:1, short_answer:2, calculation:3, essay:5) are DB persistence concerns, not domain types. They live in the generate API route collocated with the DB insert logic, not in `quiz-types.ts` which exports pure type definitions and format mappings. This avoids coupling the type layer to scoring policy.

## K011 — Gemini JSON output with Arabic text needs newline sanitization
Gemini's structured JSON output sometimes includes literal newlines inside Arabic string values (especially in reasoning/justification fields). Always sanitize newlines inside JSON string values before parsing: `text.replace(/(?<=":[ ]*")[^"]*(?=")/g, ...)` or use a try-catch with a cleanup pass. This affects evaluation scripts and any code parsing Gemini JSON that might contain Arabic prose.

## K012 — Three-stage pipeline pattern for external data integration
The pattern scrape → process → ingest with each stage independent, idempotent (skip-existing), and supporting --dry-run mode is highly resilient for external data integration. Any stage can fail and resume without repeating earlier stages. Manifest.json as the interchange format between stages enables debugging and inspection. Applied in sudanexams.com pipeline (S03).

## K013 — Triple-entry-point subject sync discipline
Three independent ingestion entry points (ingest.ts, ingest-sudanexams.ts, Colab notebook) must all share the same canonical subject set from constants.ts. When adding/removing subjects, update all three or stale mappings will produce orphan data or missing coverage. Use constants.ts nameEn values as the authoritative source for English names in all mapping dictionaries.

## K014 — examFormat strings are LLM guidance, not commands
SUBJECT_CURRICULUM_MAP examFormat strings should describe style and structure ("الامتحان يتكون من 5 أسئلة إجبارية") rather than commanding exact question counts ("أنشئ 5 أسئلة"). The quiz API's `count` parameter controls output quantity — examFormat strings that command specific counts conflict with user-selected quiz sizes. Keep them as stylistic guidance the LLM uses to shape question types and difficulty.

## K015 — Iterator spread on Map/Set fails in some TS targets
`[...map.values()]` and `[...new Set()]` can fail with TypeScript's downlevel iteration depending on the `target` in tsconfig. Always use `Array.from(map.values())` and `Array.from(set)` instead. This avoids TS target compatibility issues without needing to change compiler settings.

## K016 — Skeleton loading.tsx should be zero-import pure JSX
Next.js loading.tsx files render during route transitions for milliseconds. Import any component and you add JS bundle overhead for something barely visible. Use plain `<div>` elements with Tailwind animate-pulse on bg-bg-raised/bg-bg-card blocks. Mirror the page layout structure so the skeleton feels like the page "loading in" rather than a generic spinner.

## K017 — Supabase MCP is available for direct DB queries
Use `mcp_call(server="supabase", tool="execute_sql", args={project_id: "vofghmnqqqbxdeddzetx", query: "..."})` for read queries. Use `apply_migration` for DDL. Never use Node.js scripts with `.select()` for counting — Supabase client caps at 1000 rows per query by default, which gives wrong counts.

## K018 — Supabase default row limit is 1000
`supabase.from('table').select()` returns at most 1000 rows. To get accurate counts, use `.select('id', { count: 'exact', head: true })` or query via MCP `execute_sql` with `SELECT COUNT(*)`. Never paginate manually to count rows — use the count API.

## K019 — match_chunks search_path must include extensions
The pgvector `<=>` operator lives in the `extensions` schema. If `match_chunks` is recreated with `SET search_path = public` only, vector similarity breaks with `operator does not exist: extensions.vector <=> extensions.vector`. Always use `SET search_path = public, extensions`.

## K020 — RAG chain must not inject "not in book" disclaimers
When RAG retrieval returns empty chunks, pass an empty array to `buildChatPrompt` — never inject a string telling the AI to disclaim. The system prompt already handles empty context gracefully. Injecting disclaimer strings causes the AI to parrot "هذه المعلومة غير متوفرة في الكتاب" even for basic curriculum questions.

## K021 — Vercel Hobby serverless timeout is 10s, AI routes need maxDuration=60
All API routes calling Gemini (chat, quiz/generate, quiz/grade, guide/generate) must export `maxDuration = 60` or they'll 500 on Vercel Hobby plan. Gemini calls typically take 15-60 seconds.

## K022 — DB has 17 subjects matching the 2025 exam guide
Supabase project `vofghmnqqqbxdeddzetx` has exactly 17 subjects: 3 common (Arabic, English, Islamic Studies) + 6 sciences (Math, Physics, Chemistry, Biology, Computer Science, Engineering) + 8 arts (Basic Math, Geography, History, Islamic Studies Advanced, English Literature, French, Family Science, Arts & Design). Legacy subjects (Accounting, Business Admin, Agricultural Production, Military Science, Business Studies) were removed 2026-03-31.

## K023 — Chat suggestion buttons must use plain text, not LaTeX
Suggestion buttons in the chat empty state are rendered as plain text, not through MathMarkdown. LaTeX like `$\sin\theta$` renders as raw text. Use Arabic math notation instead: جا(ه)، جتا(ه).

## K024 — Chat suggestions should be path-aware
Sciences students see physics/biology/chemistry/math suggestions. Arts students see history/geography/literature/math suggestions. Use `academicPath` from `useProfile()` to branch.

## K025 — Git author email must match GitHub account email
Vercel Hobby plan blocks deployments when the git committer email doesn't match the GitHub account. For this project: git config user.email must be `boomout2012@gmail.com` (GitHub account email), not the Supabase login email.

## K026 — Vercel serverless kills function after stream close — persist before controller.close()
In a ReadableStream-based SSE route on Vercel, `controller.close()` signals the function is done and the runtime may kill it immediately. All Supabase writes (inserts, updates) MUST complete before `controller.close()` is called. The pattern: accumulate response text during streaming → run all DB operations → send a `{type: "persist", success}` SSE event → then `controller.close()`. This is the root cause of silent persistence failures in serverless streaming routes.

## K028 — Gemini quiz JSON needs LaTeX backslash escaping before parse
Gemini often outputs LaTeX in quiz JSON values — `\sin`, `\theta`, `\alpha`, `\pi`, etc. These are invalid JSON escape sequences. Before `JSON.parse()`, run: `cleaned.replace(/\\(?!["\\/bfnrtu])/g, "\\\\")` to double-escape any backslash not followed by a valid JSON escape character. This is a general pattern for any Gemini JSON output containing math/LaTeX content. Applied in integration test `parseQuizJSON` helper.

## K029 — Integration test suite takes 20-30 min with live APIs
The 51-test subject quality suite (17 subjects × 3 features) with 2s inter-test delay, retryWithBackoff, and 180s per-test timeout takes 20-30 minutes against live Gemini + Supabase. Rate limiting (429) is the main source of variance — retry backoff handles it but extends total runtime. Not suitable for CI without API mocking.

## K027 — gemini-2.5-flash thinking model returns multi-part responses
`generateText()` in `GeminiProvider` reads only `parts[0].text` from the Gemini response. With `gemini-2.5-flash` (a thinking model), `parts[0]` is often a thinking part with `thought: true` and the actual text is in `parts[1]` or later. For scripts needing reliable long-form generation, call the REST API directly and concatenate all non-thought parts: `parts.filter(p => !p.thought).map(p => p.text).join('')`.


## K030 — Post-generation validation beats prompt engineering for LLM output quality
When you need the LLM to NOT produce certain patterns (orphan text references, metadata questions, malformed MCQs), explicit prompt instructions alone are unreliable — the LLM may comply 80-90% of the time but never 100%. A pure-function post-generation validator that rejects violations is more reliable and debuggable. Applied in quiz-validator.ts with 5 ordered rejection checks. The validator is cheap (string matching), deterministic, and logs rejections with reason codes for monitoring. Prompt instructions remain for best-effort avoidance, but the validator is the enforcement layer.
