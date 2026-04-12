# Architecture Patterns

**Domain:** Past papers library with AI solutions, exam-aligned quizzes, and bilingual French prompts -- integrated into an existing Next.js 14 + Supabase educational app
**Researched:** 2026-04-11

## Recommended Architecture

The v1.1 milestone adds three capabilities to an existing, well-structured layered app:

1. **Past Papers Library** -- browse, filter, download PDFs; view AI-generated solutions
2. **Exam-Aligned Quiz Generation** -- RAG retrieves past paper content to shape quiz questions
3. **Bilingual French Prompts** -- Arabic instructions wrapping French academic content

All three integrate into the existing layers (Presentation, API/Route, RAG Pipeline, Data) without introducing new infrastructure. The key architectural decisions are: migrate PDFs to Supabase Storage (replacing fragile Google Drive links), extend `exam_papers` with solution and source metadata, tag ingested past-paper chunks so the retriever can prioritize them, and extend the prompt language detection to handle French as a third output mode.

### High-Level Component Map

```
[Browser]
   |
   v
[Exams Page] -----> [GET /api/exams] --------> [exam_papers table]
   |                                                    |
   |  (download)                                        | (file_url)
   +---------------> [Supabase Storage: exam-papers bucket]  (direct CDN link)
   |
   |  (view solution)
   +---------------> [GET /api/exams/[id]/solution] --> [exam_solutions table]
   |                                                       |
   |                                          (cache miss) | (pre-generated)
   |                                                       v
   |                                             [return "pending" status]
   |
[Quiz Page] -------> [POST /api/quiz/generate] --> RAG retriever (textbook + exam chunks)
                                                       |
                                                       v
                                                 [buildQuizPrompt with exam context]
                                                       |
                                                       v
                                                 [Gemini API]
```

```
[Solution Batch Script]                         [Exam Paper Ingest Script]
   |                                                    |
   v                                                    v
[scripts/generate-solutions.ts]              [scripts/ingest.ts (extended)]
   |                                                    |
   | (read chunks for paper)                            | (chunk + embed)
   | (Gemini: generate solution)                        |
   | (write to exam_solutions)                          v
   v                                            [documents table: source_type='exam_paper']
[exam_solutions table]                          [chunks table: with embeddings]
```

### Component Boundaries

| Component | Responsibility | Communicates With |
|-----------|---------------|-------------------|
| `exam_papers` table (extended) | Paper metadata: subject, year, exam type, storage paths, solution status | API routes, seed scripts |
| Supabase Storage `exam-papers` bucket | PDF file hosting with public read access | Exams page (direct download links) |
| `exam_solutions` table (new) | Cached AI-generated solutions per paper | Solution API route |
| `GET /api/exams` (extended) | Paper listing with filters; includes solution availability | Exams page client component |
| `GET /api/exams/[id]/solution` (new) | Returns cached solution or "pending" status | Solution viewer component |
| `documents` table (extended) | Adds `source_type` column to distinguish textbook vs exam paper content | Retriever (join for source filtering) |
| RAG retriever (extended) | Retrieves chunks with optional source-type weighting | Quiz generation, chat |
| `prompts.ts` (extended) | French bilingual prompt templates, exam-context quiz instructions | All AI-consuming routes |
| `prompts-i18n.ts` (extended) | New `*_FR` template constants | Prompt builder functions |
| Ingest pipeline (extended) | Ingests past paper extracted text as `source_type: 'exam_paper'` | `documents` + `chunks` tables |

### Data Flow

**Past Paper Browse + Download:**

1. Student opens `/exams` page
2. Client fetches `GET /api/exams?subjectId=X&year=Y` (existing route, enhanced with new columns)
3. API returns papers with `has_solution` computed flag and Supabase Storage URLs
4. Student clicks download -- browser opens Supabase Storage public URL directly
5. No streaming through Next.js server (avoids Vercel function timeout and egress costs)

**AI Solution Viewing:**

1. Student clicks "view solution" on a paper card
2. Client fetches `GET /api/exams/{id}/solution`
3. If solution exists in `exam_solutions` with status `published`, return it
4. If no solution exists, return `{ status: "unavailable" }` -- never generate on demand
5. Solution viewer renders markdown with KaTeX support (reuses existing chat markdown renderer)

**AI Solution Generation (Batch -- Not On-Demand):**

1. Admin runs `npx tsx scripts/generate-solutions.ts` or cron triggers it
2. Script queries `exam_papers` rows that lack a published solution
3. For each paper: retrieves ingested chunks for that paper's subject+year
4. Builds a solution prompt with full paper content as context
5. Gemini generates step-by-step solution in markdown
6. Solution stored in `exam_solutions` table with `status: 'draft'`
7. Admin reviews and flips to `status: 'published'` via Supabase dashboard

**Exam-Aligned Quiz Generation:**

1. Existing flow: `POST /api/quiz/generate` with subjectId and optional chapter
2. Enhanced retriever call: passes `sourceTypePreference: 'exam_paper'` when no specific chapter is given
3. Retriever returns a weighted mix: half exam-paper chunks, half textbook chunks (when exam chunks are available)
4. Enhanced prompt: `buildQuizPrompt` already injects subject exam format metadata via `SUBJECT_CURRICULUM_MAP`; the exam-paper chunks in context naturally align generated questions with real exam patterns
5. Result: quiz questions match real exam style because the AI sees actual exam questions as context

**French Bilingual Chat/Quiz:**

1. Student selects French subject, sends question
2. `getPromptLanguage("french")` returns `"fr"` (new third language option)
3. Prompt builder selects French template variant from `prompts-i18n.ts`
4. Template uses Arabic for instructions/structure, French for academic content examples
5. Quiz generation for French: question stems in Arabic, answer content in French where appropriate
6. The existing `instructionOverride` on the `french` SUBJECT_CURRICULUM_MAP entry is preserved and continues to inject into the subject addendum

## Patterns to Follow

### Pattern 1: Supabase Storage for PDF Hosting

**What:** Store exam paper PDFs in a Supabase Storage public bucket instead of relying on Google Drive download links.

**Why:** Current `file_url` values are `https://docs.google.com/uc?export=download&id=...` URLs. These are fragile -- Google rate-limits bulk downloads, sometimes changes URL structures, and requires redirect-following that mobile browsers handle inconsistently. Supabase Storage provides CDN-backed delivery, stable URLs, no external dependency, and fits within the free tier (1 GB storage).

**When:** As a first step during the papers phase, before building the browse UI.

**Bucket design:**

```
Bucket name: exam-papers
Access: public (no auth required for reads)
Path convention: {subject_slug}/{year}/{sanitized_title}.pdf
Examples:
  physics/2022/physics_2022_final.pdf
  math/2021/math_specialized_2021.pdf
  arabic/2020/arabic_2020.pdf
```

**Storage setup (SQL or dashboard):**

```sql
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'exam-papers',
  'exam-papers',
  true,
  10485760,  -- 10 MB max per file (exam PDFs are 200KB-5MB)
  ARRAY['application/pdf']
);
```

**RLS policy (public bucket auto-allows reads, restrict writes):**

```sql
-- Only service role can upload (no student uploads)
-- Public bucket means SELECT is automatic; no policy needed for reads
-- No INSERT/UPDATE/DELETE policies = only service-role key can write
```

**URL format after upload:**

```
https://{project-ref}.supabase.co/storage/v1/object/public/exam-papers/physics/2022/physics_2022_final.pdf
```

**Migration script pattern (`scripts/migrate-papers-to-storage.ts`):**

```typescript
// 1. Query all exam_papers rows with Google Drive file_url
// 2. For each: download PDF from Google Drive URL
// 3. Upload to Supabase Storage at the path convention
// 4. Update file_url in exam_papers to new Storage URL
// 5. Log successes/failures, handle retries
```

**Free tier capacity:** 1 GB storage serves ~500 exam PDFs at average 2 MB each. The current corpus is 36 papers (~70 MB). Even with hussamabdin.com papers added (est. ~150 papers), well within limits.

**Confidence:** HIGH -- Supabase Storage docs confirm public buckets serve via CDN with no auth. Free tier provides 1 GB, 2 GB egress/month.

### Pattern 2: exam_papers Table Schema Extension

**What:** Extend the existing `exam_papers` table with columns for exam type, paper type, source tracking, and solution status.

**Current schema:**

```sql
exam_papers (id, subject_id, year, title, file_url, solution_url, created_at)
```

**Migration:**

```sql
-- Migration 002: exam_papers v1.1 enhancements
ALTER TABLE public.exam_papers
  ADD COLUMN IF NOT EXISTS exam_type text NOT NULL DEFAULT 'final'
    CHECK (exam_type IN ('final', 'trial')),
  ADD COLUMN IF NOT EXISTS paper_type text NOT NULL DEFAULT 'questions'
    CHECK (paper_type IN ('questions', 'answers')),
  ADD COLUMN IF NOT EXISTS source text DEFAULT NULL;

-- Composite index for the primary browse query
CREATE INDEX IF NOT EXISTS idx_exam_papers_browse
  ON public.exam_papers (subject_id, year DESC, exam_type);

-- Unique constraint prevents duplicate papers from different seed runs
CREATE UNIQUE INDEX IF NOT EXISTS idx_exam_papers_dedup
  ON public.exam_papers (subject_id, year, exam_type, paper_type)
  WHERE source IS NOT NULL;
```

**Column rationale:**

| Column | Type | Why |
|--------|------|-----|
| `exam_type` | `'final' \| 'trial'` | hussamabdin.com API returns this distinction. Students want to filter "real finals" vs "trial exams" |
| `paper_type` | `'questions' \| 'answers'` | Pairs question papers with their official answer sheets without self-referential FK |
| `source` | `text \| null` | Track origin ('hussamabdin', 'edsudan', 'manual') for dedup and attribution |

**Note:** The existing `solution_url` column stays. It points to an official answer sheet PDF (when one exists). AI-generated solutions go in the separate `exam_solutions` table. This avoids conflating "official answer key PDF" with "AI-generated walkthrough".

**Finding the answer sheet for a question paper:**

```sql
-- No foreign key needed. Query by matching attributes:
SELECT * FROM exam_papers
WHERE subject_id = :subjectId
  AND year = :year
  AND exam_type = :examType
  AND paper_type = 'answers';
```

### Pattern 3: Separate exam_solutions Table

**What:** Store AI-generated solutions in a dedicated table rather than inline in `exam_papers`.

**Why:** Solutions are large markdown documents (5-20 KB each), generated asynchronously by batch script, may be regenerated as the AI model improves, and have their own lifecycle (draft vs published). Keeping them separate avoids bloating the frequently-queried `exam_papers` table.

```sql
CREATE TABLE public.exam_solutions (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  exam_paper_id uuid NOT NULL REFERENCES public.exam_papers ON DELETE CASCADE,
  content text NOT NULL,
  model_version text NOT NULL DEFAULT 'gemini-2.0-flash',
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published')),
  generated_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exam_paper_id)
);

ALTER TABLE public.exam_solutions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Exam solutions readable by authenticated users"
  ON public.exam_solutions FOR SELECT
  TO authenticated
  USING (status = 'published');

CREATE TRIGGER exam_solutions_updated_at
  BEFORE UPDATE ON public.exam_solutions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
```

**Design decisions:**
- `UNIQUE (exam_paper_id)`: one solution per paper. If regenerated, the row is updated (not a new row). The `updated_at` trigger tracks when.
- `status = 'published'` in the RLS policy: students only see reviewed solutions. Draft solutions are invisible to the app until admin flips status.
- `model_version`: tracks which Gemini model generated it, useful for deciding when to regenerate with a newer model.

**API route (`src/app/api/exams/[id]/solution/route.ts`):**

```typescript
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const supabase = createServerSupabaseClient();
  const { data: solution } = await supabase
    .from('exam_solutions')
    .select('content, generated_at, model_version')
    .eq('exam_paper_id', params.id)
    .eq('status', 'published')
    .single();

  if (!solution) {
    return NextResponse.json({ status: 'unavailable' });
  }

  return NextResponse.json({ status: 'available', solution });
}
```

### Pattern 4: Source-Type Tagging for Exam-Aware Retrieval

**What:** Add a `source_type` column to the `documents` table so the retriever can distinguish textbook chunks from exam-paper chunks and weight them appropriately.

**Why:** Quiz generation should preferentially include exam-paper chunks in context to produce exam-aligned questions. Chat should use both but can cite exam papers distinctly ("This appeared in the 2022 exam").

**Schema:**

```sql
ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS source_type text NOT NULL DEFAULT 'textbook'
    CHECK (source_type IN ('textbook', 'exam_paper', 'exam_guide', 'answer_key'));
```

**Retriever extension -- weighted retrieval:**

The existing `match_chunks` RPC queries the `chunks` table by embedding similarity. To prefer exam content for quiz generation without building a separate index:

```sql
-- New RPC: retrieves chunks with source-type weighting
CREATE OR REPLACE FUNCTION match_chunks_weighted(
  query_embedding vector(768),
  match_threshold float DEFAULT 0.5,
  match_count int DEFAULT 8,
  filter_subject_id uuid DEFAULT NULL,
  prefer_source_type text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  document_id uuid,
  subject_id uuid,
  content text,
  chapter text,
  page_number integer,
  similarity float,
  source_type text
)
LANGUAGE plpgsql
AS $$
BEGIN
  IF prefer_source_type IS NOT NULL THEN
    -- Return half from preferred source, half from everything else
    RETURN QUERY
    (
      SELECT c.id, c.document_id, c.subject_id, c.content, c.chapter,
             c.page_number,
             (1 - (c.embedding <=> query_embedding))::float AS similarity,
             d.source_type
      FROM public.chunks c
      JOIN public.documents d ON c.document_id = d.id
      WHERE (filter_subject_id IS NULL OR c.subject_id = filter_subject_id)
        AND d.source_type = prefer_source_type
        AND 1 - (c.embedding <=> query_embedding) > match_threshold
      ORDER BY c.embedding <=> query_embedding
      LIMIT match_count / 2
    )
    UNION ALL
    (
      SELECT c.id, c.document_id, c.subject_id, c.content, c.chapter,
             c.page_number,
             (1 - (c.embedding <=> query_embedding))::float AS similarity,
             d.source_type
      FROM public.chunks c
      JOIN public.documents d ON c.document_id = d.id
      WHERE (filter_subject_id IS NULL OR c.subject_id = filter_subject_id)
        AND d.source_type != prefer_source_type
        AND 1 - (c.embedding <=> query_embedding) > match_threshold
      ORDER BY c.embedding <=> query_embedding
      LIMIT match_count / 2
    )
    ORDER BY similarity DESC;
  ELSE
    -- No preference: original behavior
    RETURN QUERY
    SELECT c.id, c.document_id, c.subject_id, c.content, c.chapter,
           c.page_number,
           (1 - (c.embedding <=> query_embedding))::float AS similarity,
           d.source_type
    FROM public.chunks c
    JOIN public.documents d ON c.document_id = d.id
    WHERE (filter_subject_id IS NULL OR c.subject_id = filter_subject_id)
      AND 1 - (c.embedding <=> query_embedding) > match_threshold
    ORDER BY c.embedding <=> query_embedding
    LIMIT match_count;
  END IF;
END;
$$;
```

**TypeScript retriever changes (`src/lib/rag/retriever.ts`):**

```typescript
export async function retrieveRelevantChunks(
  query: string,
  subjectId?: string,
  topK: number = 5,
  preferSourceType?: 'exam_paper' | null  // NEW parameter
): Promise<RetrievedChunk[]> {
  // ... existing embedding + subject resolution ...

  const { data, error } = await supabase.rpc("match_chunks_weighted", {
    query_embedding: embeddingStr,
    match_threshold: 0.5,
    match_count: topK,
    filter_subject_id: resolvedSubjectId,
    prefer_source_type: preferSourceType ?? null,
  });
  // ... existing mapping ...
}
```

**Quiz generation integration (`src/app/api/quiz/generate/route.ts`):**

```typescript
// Existing: retrieveRelevantChunks(query, subjectId, 8)
// Changed:  retrieveRelevantChunks(query, subjectId, 8, 'exam_paper')
// This gives quiz generation 4 exam-paper chunks + 4 textbook chunks
```

**Chat stays unchanged:** `retrieveRelevantChunks(question, subjectId)` -- no source preference means all sources mixed by pure similarity.

### Pattern 5: French Bilingual Prompt Architecture

**What:** Extend the prompt language system from binary (ar/en) to ternary (ar/en/fr), where French uses Arabic meta-instructions wrapping French academic content.

**Current state analysis:**
- `getPromptLanguage()` returns `"ar"` for French (not in `ENGLISH_SUBJECT_SLUGS`)
- The `french` entry in `SUBJECT_CURRICULUM_MAP` has `instructionOverride` that says "explain grammar in Arabic, give examples in French"
- This override is injected into the subject addendum by `getSubjectAddendum()`
- Currently, French uses the full Arabic prompt template plus the override paragraph

**This already mostly works.** The instructionOverride approach handles the bilingual behavior for chat and study guides. The main gap is quiz generation, where question formatting needs explicit bilingual handling.

**Recommended approach -- minimal extension:**

Step 1: Add `"fr"` as a third language return value:

```typescript
// In prompts.ts
const FRENCH_SUBJECT_SLUGS = new Set(["french"]);

export function getPromptLanguage(subjectSlug?: string): "ar" | "en" | "fr" {
  if (subjectSlug && ENGLISH_SUBJECT_SLUGS.has(subjectSlug)) return "en";
  if (subjectSlug && FRENCH_SUBJECT_SLUGS.has(subjectSlug)) return "fr";
  return "ar";
}
```

Step 2: Add French quiz template in `prompts-i18n.ts`:

```typescript
export const QUIZ_GENERATION_PROMPT_FR = `أنت أستاذ سوداني متمرس يُعدّ أسئلة اللغة الفرنسية على نمط الشهادة السودانية.

## تعليمات خاصة بمادة اللغة الفرنسية:
- الأسئلة تُكتب بأسلوب ثنائي اللغة: التعليمات بالعربية والمحتوى الأكاديمي بالفرنسية
- أسئلة القواعد: اشرح المطلوب بالعربية، الجمل والأمثلة بالفرنسية
- أسئلة القراءة: النص بالفرنسية، الأسئلة بالعربية أو بالفرنسية حسب نمط الامتحان
- أسئلة الإنشاء: التعليمات بالعربية، الإجابة المتوقعة بالفرنسية
- خيارات الاختيار من متعدد بالفرنسية

{subject_section}

## السياق:
{context}

## المطلوب:
أنشئ {count} أسئلة بصيغة JSON.

{format_instructions}

أرجع JSON array فقط بدون أي نص إضافي.

${INJECTION_GUARDRAIL_FR}`;
```

Step 3: For chat and study guides, the existing Arabic template + `instructionOverride` is sufficient. No separate French chat template needed.

Step 4: Update prompt builders to handle `"fr"`:

```typescript
export function buildQuizPrompt(contextChunks, count, subjectSlug, formatCounts, topic) {
  const lang = getPromptLanguage(subjectSlug);
  const template = lang === "en" ? QUIZ_GENERATION_PROMPT_EN
                 : lang === "fr" ? QUIZ_GENERATION_PROMPT_FR
                 : QUIZ_GENERATION_PROMPT;
  // ... rest unchanged
}

// For chat and study guide: no change needed
// "fr" falls through to Arabic template, instructionOverride handles bilingual behavior
export function buildChatPrompt(contextChunks, subjectSlug) {
  const lang = getPromptLanguage(subjectSlug);
  // For chat: French uses Arabic template (instructionOverride already handles it)
  const template = lang === "en" ? CHAT_SYSTEM_PROMPT_EN : CHAT_SYSTEM_PROMPT;
  // ... rest unchanged
}
```

**Key design decision:** French does NOT need a fully separate chat template. The existing Arabic template + the `instructionOverride` field on the `french` subject already produces the right bilingual behavior. Only the quiz generation template needs a French variant because quiz formatting instructions are structurally different (bilingual question stems, French answer options).

### Pattern 6: Exam Paper Ingestion into RAG

**What:** Extend the existing ingest pipeline to process past exam paper text into the RAG knowledge base, tagged with `source_type: 'exam_paper'`.

**Why:** When exam paper content is in the vector database, quiz generation naturally produces exam-aligned questions, and chat can reference real exam questions.

**The pipeline already supports this.** The existing `scripts/ingest-sudanexams.ts` ingests extracted exam text from `data/sudanexams/extractions/`. It uses the same chunker, embedder, and Supabase storage as textbook ingestion. The only change needed is setting `source_type: 'exam_paper'` on the document row.

**Ingest script modification:**

```typescript
// In ingest-sudanexams.ts or a new ingest-exam-papers.ts
const { data: doc, error: docError } = await supabase
  .from("documents")
  .insert({
    subject_id: subjectUUID,
    title: `${subjectName} - Exam ${year}`,
    source_url: paper.fileUrl,
    file_type: "gemini_extraction",
    source_type: "exam_paper",  // NEW: tags this document as exam content
    chapter: `Exam ${year}`,
  })
  .select("id")
  .single();
```

**Chunk metadata for exam papers:**

When exam papers are chunked, the `chapter` metadata should include the year and question number when extractable. Example: `chapter: "2022 السؤال الثالث"`. This allows the chat prompt's citation system to produce useful references like "This appeared in the 2022 exam, Question 3."

## Anti-Patterns to Avoid

### Anti-Pattern 1: Streaming PDFs Through Vercel Functions

**What:** Creating an API route that fetches a PDF from Supabase Storage and streams it to the client.

**Why bad:** Vercel serverless functions have execution time limits (10s on free tier, 60s on Pro) and a 4.5 MB response body limit. Exam PDFs can reach 5-10 MB. Streaming through the function doubles bandwidth costs (Supabase egress + Vercel egress) and the function stays alive for the entire download.

**Instead:** Use Supabase Storage public bucket URLs directly. The `file_url` in `exam_papers` points to the CDN URL. The browser downloads from Supabase, never touching the Next.js server. The exams page renders `<a href={paper.file_url} target="_blank">` which is what it already does.

### Anti-Pattern 2: Generating Solutions On-Demand Per Request

**What:** When a student clicks "view solution", triggering Gemini to generate the solution in real-time.

**Why bad:** Solution generation for a full exam paper takes 30-60 seconds of Gemini API time. This exceeds Vercel function timeouts, creates terrible UX (student stares at spinner), wastes API quota when multiple students view the same paper, and produces non-deterministic results (different students see different solutions).

**Instead:** Pre-generate solutions in batch via `scripts/generate-solutions.ts`. Store in `exam_solutions` table. The API route only reads cached solutions. If no published solution exists, return `{ status: "unavailable" }` and show a "Solution coming soon" message. Never generate inline.

### Anti-Pattern 3: Separate RAG Index for Exam Papers

**What:** Creating a second vector table or a separate `match_chunks_exam` function for exam paper embeddings.

**Why bad:** Fragments the knowledge base. Chat benefits from both textbook and exam content simultaneously. Maintaining two indexes doubles embedding storage and complicates retriever logic. The `chunks` table ivfflat index performs well with mixed content.

**Instead:** Use the same `chunks` table. Tag the parent `documents` row with `source_type`. The `match_chunks_weighted` RPC handles source preference via a join, keeping a single embedding index.

### Anti-Pattern 4: Hardcoding French Detection in API Routes

**What:** Adding `if (subjectId === 'french')` checks in chat, quiz, and guide API routes to toggle bilingual formatting.

**Why bad:** Scatters language logic across multiple files. When a new bilingual subject is added (hypothetically Arabic Literature with classical Arabic quotes), every route needs changes.

**Instead:** All language-specific behavior lives in two places: `prompts.ts` (language detection + template selection) and `SUBJECT_CURRICULUM_MAP` (per-subject metadata). Routes are language-agnostic -- they call `buildChatPrompt(chunks, subjectSlug)` and the prompt system handles everything.

### Anti-Pattern 5: Storing Solutions as PDF Files in Storage

**What:** Having the AI generate a solution, render it to PDF, and store it in Supabase Storage alongside the exam paper PDF.

**Why bad:** PDFs are opaque to search, hard to update when the AI improves, cannot be rendered with KaTeX (math formatting), and double the storage requirements. The existing app already has excellent markdown rendering with KaTeX support in the chat interface.

**Instead:** Store solutions as markdown text in `exam_solutions.content`. Render in the browser using the same `react-markdown` + `rehype-katex` + `remark-math` stack already used for chat messages. Solutions with math equations render beautifully, are searchable, and trivially updatable.

## Scalability Considerations

| Concern | Current (36 papers) | At 200 papers | At 1000+ papers |
|---------|---------------------|---------------|-----------------|
| Storage (PDFs) | ~70 MB (within 1 GB free) | ~400 MB (still free) | ~2 GB (needs Pro tier 5 GB) |
| Listing query | No pagination needed | Add cursor pagination | Pagination + composite index |
| Solution generation | Manual batch, ~30 min | Batch with rate limiting, ~3 hrs | Queue system (pg_cron) |
| RAG chunks from exams | ~500 chunks added | ~3K chunks added | ~15K chunks; increase ivfflat lists |
| Embedding cost | ~$0.01 per paper (Gemini embedding) | ~$2 total | ~$10 total |
| Solution storage | ~180 KB (5 KB * 36) | ~1 MB | ~5 MB (trivial in PostgreSQL) |

## Integration Points with Existing Architecture

### Existing Code Requiring Changes

| File | Change | Scope |
|------|--------|-------|
| `src/app/api/exams/route.ts` | Add `exam_type` filter, join `exam_solutions` for `has_solution` flag | Small |
| `src/app/(authenticated)/exams/page.tsx` | Add solution viewer panel, exam type filter pills, paper type badges | Medium |
| `src/lib/rag/prompts.ts` | Add `"fr"` to `getPromptLanguage()`, update `buildQuizPrompt` to select FR template | Small |
| `src/lib/rag/prompts-i18n.ts` | Add `QUIZ_GENERATION_PROMPT_FR` constant | Small |
| `src/lib/rag/retriever.ts` | Add `preferSourceType` parameter, call `match_chunks_weighted` | Small |
| `src/app/api/quiz/generate/route.ts` | Pass `preferSourceType: 'exam_paper'` to retriever | Trivial |
| `scripts/seed-hussamabdin-papers.ts` | Populate new `exam_type`, `paper_type`, `source` columns | Small |
| `scripts/ingest-sudanexams.ts` (or new script) | Set `source_type: 'exam_paper'` on document rows | Trivial |

### New Files Required

| File | Purpose |
|------|---------|
| `supabase/migrations/002_exam_papers_v11.sql` | Schema migration: exam_papers extensions, exam_solutions table, source_type column, weighted RPC |
| `src/app/api/exams/[id]/solution/route.ts` | GET cached solution for a paper |
| `src/components/exams/SolutionViewer.tsx` | Renders markdown solution with KaTeX (reuses chat markdown pipeline) |
| `src/components/exams/PaperCard.tsx` | Enhanced card with download link, solution badge, exam type label |
| `src/components/exams/ExamFilters.tsx` | Subject + year + exam type filter component |
| `scripts/generate-solutions.ts` | Batch AI solution generation for papers without solutions |
| `scripts/migrate-papers-to-storage.ts` | Upload Google Drive PDFs to Supabase Storage, update URLs |

### Files Requiring NO Changes

These existing systems are transparent to v1.1 changes:

- `src/lib/ai/` -- AI provider abstraction (already supports all needed operations)
- `src/lib/rag/chain.ts` -- RAG chain (consumes prompts, transparent to template changes)
- `src/lib/rag/chunker.ts` -- Chunker works identically for exam papers as textbooks
- `src/lib/rag/embeddings.ts` -- Embedding pipeline unchanged
- `src/lib/constants.ts` -- Subject definitions (French already listed with correct metadata)
- `src/lib/quiz-types.ts` -- Quiz format system (French already mapped: primary short_answer, secondary essay)
- `src/lib/quiz-validator.ts` -- Question validation logic unchanged
- `src/lib/supabase/client.ts`, `src/lib/supabase/server.ts` -- Supabase clients unchanged
- `src/contexts/UserProfileContext.tsx` -- Profile context unchanged
- Auth flow, middleware, dashboard, chat page, guide page -- All unaffected
- `src/lib/usage.ts` -- Usage limits (add 'exam_solution' feature if solution viewing should be limited)

## Build Order Dependencies

```
1. Schema migration (002_exam_papers_v11.sql)
   |
   +-> 2a. Migrate PDFs to Supabase Storage
   |        +-> 2b. Update seed scripts for new columns
   |
   +-> 3a. Add source_type to documents + ingest exam papers
   |        +-> 4a. Extend retriever with weighted RPC
   |                 +-> 5a. Update quiz generation to prefer exam chunks
   |
   +-> 3b. Create exam_solutions table
   |        +-> 4b. Build solution generation script
   |                 +-> 5b. Build solution viewer API + component
   |
   +-> 3c. Extend prompts for French bilingual
            (independent of 3a/3b, can be done in parallel)

6. Update exams page UI (depends on 2a, 5b being ready)
```

**Critical path:** 1 -> 3a -> 4a -> 5a (schema -> ingest -> retriever -> quiz alignment) is the main value chain for exam-aligned quizzes. French prompts (3c) and solution viewing (3b -> 4b -> 5b) are independent tracks.

## Sources

- [Supabase Storage Buckets](https://supabase.com/docs/guides/storage/buckets/fundamentals) -- bucket types, public vs private, file limits
- [Supabase Storage Access Control](https://supabase.com/docs/guides/storage/security/access-control) -- RLS for storage.objects, ownership model
- [Supabase Storage Serving](https://supabase.com/docs/guides/storage/serving/downloads) -- download URLs, CDN delivery
- [Supabase Storage Limits](https://supabase.com/docs/guides/storage/uploads/file-limits) -- 50 MB file limit on free tier
- [Supabase Storage Pricing](https://supabase.com/docs/guides/storage/pricing) -- 1 GB storage, 2 GB egress on free tier
- Codebase analysis: `src/lib/rag/prompts.ts` (prompt templates, subject curriculum map, builder functions), `src/lib/rag/prompts-i18n.ts` (English templates, French instructionOverride already exists), `src/lib/rag/retriever.ts` (vector search via match_chunks RPC), `src/lib/rag/chain.ts` (RAG chain consuming prompts), `src/app/api/exams/route.ts` (current exam listing), `src/app/(authenticated)/exams/page.tsx` (current exams UI), `src/app/api/quiz/generate/route.ts` (quiz generation pipeline), `src/lib/quiz-types.ts` (subject format mapping), `supabase/schema.sql` (current table definitions), `scripts/seed-hussamabdin-papers.ts` (existing paper seeder with manifest structure), `scripts/ingest-sudanexams.ts` (existing exam text ingestion)

---

*Architecture research: 2026-04-11*
