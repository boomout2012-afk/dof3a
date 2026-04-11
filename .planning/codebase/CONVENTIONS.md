# Coding Conventions

**Analysis Date:** 2026-04-11

## Naming Patterns

**Files:**
- PascalCase for React components: `ChatSessions.tsx`, `QuestionRenderer.tsx`
- camelCase for utility files: `chunker.ts`, `subjects.ts`, `constants.ts`
- kebab-case for directories organizing features: `src/components/chat/`, `src/components/quiz/`
- API routes follow file structure: `src/app/api/chat/route.ts`, `src/app/api/quiz/generate/route.ts`

**Functions:**
- camelCase for all functions: `resolveSubjectId()`, `getAllSubjects()`, `chunkDocument()`, `ragChatStream()`
- Prefix internal/private functions conceptually with context: `createServiceClient()`, `extractPageMarkers()`
- Async functions follow camelCase: `fetchSessions()`, `handleDelete()`, `getSubjectsFromDB()`

**Variables:**
- camelCase for all variables: `cachedSubjects`, `activeSessionId`, `fullResponseText`, `overlapSize`
- UPPER_SNAKE_CASE for module-level constants: `DEFAULT_OPTIONS`, `SUBJECTS`, `OCR_PAGE_MARKER`, `SENTENCE_BOUNDARY`
- Const for constant objects at module level: `const SLUG_TO_NAME_EN`, `const DEFAULT_MAX_SCORE`

**Types:**
- PascalCase for all types and interfaces: `SubjectRecord`, `ChatMessage`, `Chunk`, `ChunkMetadata`, `ChatSessionsProps`
- Suffix component prop interfaces with `Props`: `ChatSessionsProps`, `QuestionRendererProps`
- Use `type` for unions/aliases: `export type QuestionType = "mcq" | "short_answer" | "essay" | "calculation"`
- Use `interface` for object shapes when extensibility matters: `export interface Chunk { content: string; metadata: ChunkMetadata; }`

## Code Style

**Formatting:**
- ESLint with Next.js core-web-vitals config (`extends: "next/core-web-vitals"`)
- 2-space indentation (standard TypeScript/JavaScript)
- Semicolons required
- No Prettier config — relies on ESLint's suggestions

**Linting:**
- Config: `.eslintrc.json` with `extends: "next/core-web-vitals"`
- Run: `npm run lint`
- Key rules enforced by Next.js ESLint config: unused vars, no explicit `any`, React best practices

## Import Organization

**Order:**
1. External dependencies (React, Next.js, Supabase, etc.): `import { useState } from "react"`, `import { createClient } from "@supabase/supabase-js"`
2. Internal path aliases: `import { ragChatStream } from "@/lib/rag/chain"`, `import { SUBJECTS } from "@/lib/constants"`
3. Relative imports: `import { extractPageMarkers } from "./chunker"` (rare — use path aliases)

**Path Aliases:**
- `@/*` maps to `./src/*` (defined in `tsconfig.json`)
- All internal imports use `@/` prefix: `@/lib/`, `@/components/`, `@/app/`
- Never use relative `../` paths — use aliases instead

**Barrel Files:**
- Not actively used; components are imported directly
- Some lib modules export multiple functions (e.g., `@/lib/rag/chunker` exports `chunkDocument`, `Chunk`, `ChunkMetadata`)

## Error Handling

**Patterns:**
- Throw `Error` with descriptive message: `throw new Error("Failed to fetch subjects: ${error.message}")`
- Log with bracket context in console.error: `console.error("[chat] Failed to auto-create session:", error.message)`
- Bracket context includes feature name (kebab or camelCase): `[ChatSessions]`, `[chat/sessions]`, `[quiz-validator]`
- API routes return error JSON: `return NextResponse.json({ error: "..." }, { status: 400 })`
- Non-critical failures may log but continue (e.g., session persistence in chat — don't break UX)
- Try-catch wraps async operations; errors logged, UI continues where safe

**Error Recovery:**
- Database persistence failures don't break chat streaming — graceful degradation
- Unknown subject slugs don't fail the entire request — continue with generic chat
- Missing env vars throw immediately (fail fast for configuration issues)

## Logging

**Framework:** console (no dedicated logger)

**Patterns:**
- Use `console.error()` for errors
- Use `console.log()` rarely — only for critical debug info
- Always include context bracket: `console.error("[feature] message:", details)`
- Include key identifiers in error logs: user ID, session ID, subject ID where relevant
- Example: `console.error("[chat] persist user-msg failed | user=${user.id} session=${activeSessionId} code=${userMsgError.code} msg=${userMsgError.message}")`

## Comments

**When to Comment:**
- Document complex regex patterns: `// OCR-style: [صفحة 5] or [صفحة ٥]`
- Explain business logic that isn't obvious: `// Resolve subject slug → UUID if provided`
- Mark implementation notes: `// On Vercel serverless, the function is killed after controller.close(), so all DB writes must complete before we close.`
- Section headers using dashes: `// --- Auth + session setup ---`, `// --- Page marker patterns ---`

**JSDoc/TSDoc:**
- Used for public function signatures and complex types
- Example from `chunker.ts`:
  ```typescript
  /**
   * Scan text for page markers, record their positions and values,
   * then return cleaned text with markers stripped.
   */
  function extractPageMarkers(text: string): {
    cleaned: string;
    markers: PageAnnotation[];
  }
  ```
- Document type properties: `/** Target chunk size in characters. Default: 1000 */`
- Include defaults and value ranges in JSDoc

## Function Design

**Size:** Keep functions focused. Examples range from 10–50 lines for utility functions, 20–80 lines for API route handlers.

**Parameters:**
- Use destructuring for object parameters: `{ message, subjectId, chatHistory, sessionId } = await req.json()`
- Accept options objects for configurable behavior: `chunkDocument(text, { targetSize: 400, maxSize: 500 })`
- Optional parameters marked with `?` in interfaces

**Return Values:**
- Be explicit: return structured objects, not bare values when context matters
- Use discriminated unions for multiple return types: `{ cleaned: string; markers: PageAnnotation[] }`
- Async functions always return Promises: `async function getAllSubjects(): Promise<SubjectRecord[]>`

## Module Design

**Exports:**
- Named exports for functions and types (preferred): `export function resolveSubjectId()`, `export interface SubjectRecord`
- Default exports only for React page components and layout components (Next.js pattern)
- Group related exports together

**Barrel Files:**
- Lib modules typically export main function plus supporting types
- Example: `chunker.ts` exports `chunkDocument()`, `Chunk`, `ChunkMetadata`, `ChunkOptions`
- Encourages imports like `import { chunkDocument, Chunk } from "@/lib/rag/chunker"`

**Module Structure:**
- Group related functionality: all RAG logic under `src/lib/rag/`, all chat components under `src/components/chat/`
- Use section comments (`// --- Section Name ---`) to organize module internals
- Place types first, then implementation, then tests

---

*Convention analysis: 2026-04-11*
