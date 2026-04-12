# Project Research Summary

**Project:** Dof3a v1.1 -- Exam Alignment & Past Papers
**Domain:** AI-powered exam preparation with past paper library (Sudan Certificate / educational technology)
**Researched:** 2026-04-11
**Confidence:** HIGH

## Executive Summary

Dof3a v1.1 is an integration and content milestone, not a technology adoption milestone. All four research tracks converge on the same conclusion: the existing stack (Next.js 14, Supabase, Gemini API, RAG pipeline) already contains every tool needed. Zero new npm dependencies are required. The work is threefold: (1) fix the data foundation by migrating PDFs from fragile Google Drive links to Supabase Storage and ingesting past papers into RAG, (2) extend three prompt-layer systems (French bilingual templates, exam-context quiz generation, AI solution generation), and (3) refresh the exams page UI to surface solutions, filter by exam type, and handle empty states gracefully.

The recommended approach is data-first. Every user-facing feature -- AI solutions, exam-aligned quizzes, French bilingual fixes -- depends on past paper content being ingested into the RAG pipeline with proper source-type tagging. Without this, prompt engineering changes operate on the same generic Gemini knowledge that produces the wrong topics students complain about. The critical architectural decision is to tag ingested exam papers with `source_type: 'exam_paper'` in the existing `documents` table and use a weighted retrieval function (`match_chunks_weighted`) that blends exam-paper chunks with textbook chunks. This avoids the anti-pattern of building a separate vector index while preventing exam questions from contaminating concept-explanation retrieval.

The top three risks are: (1) AI-generated solutions containing wrong math/science answers that students trust and memorize -- mitigated by mandatory disclaimers, batch pre-generation with admin review before publishing, and a "Report Error" mechanism; (2) RAG quality contamination when exam questions are retrieved instead of textbook explanations -- mitigated by source-type tagging and weighted retrieval; and (3) French bilingual prompts collapsing to pure Arabic or pure French output -- mitigated by a dedicated French quiz template with few-shot examples and post-generation Latin-character validation. All three risks have concrete prevention strategies documented in the architecture and pitfalls research.

## Key Findings

### Recommended Stack

No new dependencies. The existing Supabase JS client (v2.47.0) includes the Storage client for PDF hosting. Gemini REST API supports inline base64 PDF input for solution generation. The prompt system in `prompts.ts` / `prompts-i18n.ts` supports extension to a third language mode. PDF extraction (`pdf-parse`, `tesseract.js`), markdown rendering (`react-markdown`, `rehype-katex`, `remark-math`), and input validation (`zod`) are all already installed.

**Core technologies (all existing):**
- **Supabase Storage (public bucket):** PDF hosting with CDN delivery, replacing unreliable Google Drive URLs. Free tier covers ~500 papers at 2 MB average.
- **Gemini REST API (inline base64 PDF):** Solution generation by passing exam paper PDFs directly in the API request body. ~258 tokens per PDF page, well under the 20 MB inline limit.
- **Prompt system extension (prompts-i18n.ts):** French bilingual templates using Arabic metalanguage with French academic content. Research shows 49% improvement with mixed-language prompts over monolingual.

**Schema additions:**
- `exam_solutions` table: stores AI-generated markdown solutions per paper with draft/published lifecycle
- `exam_papers` extensions: `exam_type` (final/trial), `paper_type` (questions/answers), `source` (attribution)
- `documents.source_type` column: distinguishes textbook vs exam_paper content for weighted retrieval
- `match_chunks_weighted` RPC: retriever function that blends source types by preference

### Expected Features

**Must have (table stakes):**
- Browse papers by subject + year (exists, no changes needed)
- Direct PDF download from Supabase Storage (replace Google Drive links)
- Solution availability indicator (badge when `exam_solutions` row exists)
- AI-generated solutions for papers without official answers (the core v1.1 deliverable)
- French bilingual format fix: Arabic instructions + French content at the quiz output level
- Quiz topic alignment with real exam patterns via ingested past paper RAG content
- More years of past papers (expand from 36 to 100+ from hussamabdin.com)
- Paper + solution paired view on exams page

**Should have (differentiators, build if time allows):**
- "Practice this paper" quiz mode (mirrors a specific paper structure)
- Topic frequency analysis ("Magnetic fields appeared in 8/10 physics papers")
- "Explain this question" deep-link from exams page to chat with paper context
- Quiz difficulty calibration using student `avg_quiz_score`

**Defer (v1.2+):**
- In-app PDF viewer (heavy JS bundle, browser PDF viewer works, top complaint in competitor apps)
- User-uploaded papers (quality control, copyright, moderation burden)
- Social features, gamification, offline/PWA, full-text paper search, real-time streaming solutions

### Architecture Approach

The architecture extends the existing four-layer stack (Presentation, API/Route, RAG Pipeline, Data) along three independent tracks that share a common prerequisite: the schema migration. Track A (exam-aware retrieval) adds source-type tagging to documents and a weighted retrieval RPC, feeding into quiz generation. Track B (solution generation) adds a batch script, solution storage table, and read-only API route. Track C (French bilingual prompts) adds a quiz-specific French template and extends language routing from binary (ar/en) to ternary (ar/en/fr). All three tracks converge at the exams page UI refresh.

**Major components:**
1. **Supabase Storage `exam-papers` bucket** -- public CDN-backed PDF hosting, replacing Google Drive
2. **`exam_solutions` table + solution API** -- cached AI solutions with admin review workflow (draft -> published)
3. **Weighted RAG retriever** -- `match_chunks_weighted` RPC blending exam-paper and textbook chunks
4. **French prompt template** -- `QUIZ_GENERATION_PROMPT_FR` in prompts-i18n.ts with bilingual formatting instructions
5. **Batch solution generator** -- `scripts/generate-solutions.ts` for pre-generating solutions offline

### Critical Pitfalls

1. **Google Drive links break silently** -- The 36 existing papers use undocumented `uc?export=download` URLs that Google has already changed once. Fix: migrate to Supabase Storage as the first task. Add `storage_provider` abstraction for future flexibility.
2. **AI solutions contain wrong answers students trust** -- LLMs hallucinate on multi-step math. Solutions carry implied authority. Fix: mandatory AI-generated disclaimer on every solution, batch pre-generation with admin review (draft -> published workflow), "Report Error" button, and manual verification for Math/Physics/Chemistry.
3. **Exam paper ingestion contaminates RAG** -- Exam questions have high cosine similarity to textbook topics but are structurally different. Fix: `source_type` column on documents, weighted retrieval function, exam-paper chunks excluded from chat by default.
4. **French bilingual prompts collapse to monolingual** -- The current `instructionOverride` is a weak signal in a 400+ token Arabic prompt. Fix: dedicated French quiz template with few-shot examples, post-generation Latin-character validation, and `unicode-bidi: isolate` CSS for RTL/LTR rendering.
5. **Quiz topic drift after paper ingestion** -- `keyTopics` arrays contain 5-7 items per subject; real exams cover many more sub-topics. Fix: expand `keyTopics` from exam guide content BEFORE ingesting papers.

## Implications for Roadmap

Based on the dependency analysis across all four research files, the milestone naturally decomposes into 4 phases with a strict ordering for the first two.

### Phase 1: Schema and Storage Foundation
**Rationale:** Every subsequent feature depends on the schema migration and storage strategy. The architecture research identifies this as the single critical-path prerequisite. The pitfalls research confirms that Google Drive links are already unreliable and must be replaced before building any UI on top of them.
**Delivers:** Database migration (`exam_papers` extensions, `exam_solutions` table, `documents.source_type`, `match_chunks_weighted` RPC), Supabase Storage bucket creation, PDF migration script, expanded `keyTopics` arrays.
**Addresses:** Storage reliability (table stake), dedup protection, exam type filtering capability.
**Avoids:** Pitfall 1 (Google Drive link breakage), Pitfall 5 (storage exhaustion -- calculate budget first), Pitfall 6 (topic drift -- expand keyTopics before ingestion).

### Phase 2: Data Ingestion and RAG Enhancement
**Rationale:** The features research identifies data ingestion as the single most impactful change -- AI solutions, quiz alignment, and French fixes all depend on having real exam content in RAG. Architecture research confirms the weighted retrieval approach. Must complete before building user-facing features.
**Delivers:** Past paper ingestion pipeline (with source_type tagging and quality gates), French curriculum content ingestion, weighted retriever integration, paper catalog expansion from hussamabdin.com (36 -> 100+ papers).
**Addresses:** Quiz topic alignment (table stake), foundation for AI solutions, foundation for French content accuracy.
**Avoids:** Pitfall 3 (RAG contamination -- source-type tagging prevents it), Pitfall 7 (OCR quality -- quality gates catch garbled extractions), Pitfall 12 (exam guide ingestion prerequisite).

### Phase 3: AI Features (Solutions + French + Quiz Alignment)
**Rationale:** Three independent feature tracks that all depend on Phase 2 data being in place. They can be built in parallel since they touch different code paths (solution generation script + API, prompt templates, quiz generation route). Architecture research confirms these share no code dependencies after the retriever enhancement.
**Delivers:** Batch solution generation script + solution API route + solution viewer component, French bilingual quiz template + language routing update, quiz topic distribution enforcement + post-generation topic validation.
**Addresses:** AI-generated solutions (core v1.1 deliverable), French bilingual fix (most-requested student feedback), quiz exam alignment (second most-requested feedback).
**Avoids:** Pitfall 2 (wrong AI answers -- draft/published workflow with admin review), Pitfall 4 (French monolingual collapse -- dedicated template with few-shot examples), Pitfall 10 (API quota -- batch generation, not on-demand).

### Phase 4: Exams Page UI Refresh
**Rationale:** UI work comes last because it surfaces all the data and features from Phases 1-3. Building UI before the data layer is ready produces throwaway code. Architecture research identifies specific new components (SolutionViewer, PaperCard, ExamFilters) that depend on the API changes from Phase 3.
**Delivers:** Solution viewer panel with KaTeX rendering, exam type filter pills, paper+solution paired buttons, solution availability badges, paper count per subject, empty states for missing subjects and pending solutions, RTL/LTR isolation for French content.
**Addresses:** Paper + solution paired view (table stake), solution availability indicator (table stake), empty state UX (minor pitfall).
**Avoids:** Pitfall 11 (missing subject empty states), Pitfall 13 (RTL/LTR rendering breaks in French questions).

### Phase Ordering Rationale

- Phase 1 before Phase 2: Schema migration creates the columns and functions that the ingestion pipeline writes to. Attempting ingestion without `source_type` on documents means retroactive tagging later.
- Phase 2 before Phase 3: AI solutions generated without ingested paper chunks produce generic answers. French fixes without French RAG content fall back to the same generic Gemini behavior students already complain about. Quiz alignment without exam paper chunks in the retriever changes nothing.
- Phase 3 before Phase 4: UI components need stable API responses to render. The solution viewer needs the solution API. The exam filter needs the new `exam_type` column populated.
- Phase 3 tasks are parallelizable: Solution generation, French prompts, and quiz alignment touch different files and can be developed concurrently.

### Research Flags

Phases likely needing deeper research during planning:
- **Phase 2 (Data Ingestion):** Arabic OCR quality on scanned exam papers is unpredictable. Run a pilot batch of 3-5 papers before committing to full-corpus processing.
- **Phase 3 (French Prompts):** Specific Arabic+French prompt wording needs iteration with real Sudanese French exam papers. Test 5 scenarios: grammar, reading comprehension, vocabulary, conjugation, essay.

Phases with standard patterns (skip research-phase):
- **Phase 1 (Schema and Storage):** Supabase Storage, SQL migrations, and RPC functions are thoroughly documented.
- **Phase 4 (UI Refresh):** React component patterns, RTL CSS, and KaTeX rendering are established.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Zero new dependencies. All tools verified against existing package.json. Supabase Storage free tier limits calculated. Gemini inline PDF support confirmed via official docs. |
| Features | HIGH | Based on direct codebase inspection, existing schema analysis, student feedback from PROJECT.md, and competitor landscape review. |
| Architecture | HIGH | Patterns grounded in existing code. Integration points identified file-by-file. Weighted retrieval RPC designed with concrete SQL. |
| Pitfalls | HIGH | Top pitfalls verified against actual codebase. Prevention strategies are specific and implementable. |

**Overall confidence:** HIGH

### Gaps to Address

- **Arabic OCR quality on exam papers:** Gemini PDF vision works for textbooks but exam papers have different characteristics. Must pilot-test before full ingestion. Handle during Phase 2.
- **French prompt effectiveness:** The bilingual pattern is well-supported by research but specific Sudanese French curriculum prompt wording needs empirical tuning. Handle during Phase 3.
- **Supabase free tier headroom:** Current database size unknown. Must check dashboard before Phase 2 ingestion. If approaching 400 MB, need optimization plan or upgrade decision.
- **Copyright posture:** Hosting papers in Supabase Storage changes legal posture from linking to hosting. Low enforcement risk but policy decision should be documented in Phase 1.
- **Solution accuracy for STEM subjects:** No automated verification for multi-step math/physics solutions. Manual review needed before publishing.

## Sources

### Primary (HIGH confidence)
- Supabase Storage docs: bucket types, CDN, RLS, file limits, bandwidth, pricing
- Gemini API docs: document processing, inline base64, file input methods, token costs
- Codebase analysis: prompts.ts, prompts-i18n.ts, retriever.ts, chain.ts, quiz-validator.ts, quiz-types.ts, constants.ts, exams route, schema.sql, seed scripts, ingest scripts

### Secondary (MEDIUM confidence)
- hussamabdin.com/edsudan: primary data source for paper expansion (680+ exams, 23 years)
- Multilingual prompt engineering research (arxiv.org): 49% improvement with mixed-language prompts
- Arabic/French code-switching research: validates bilingual pedagogical pattern
- Past paper app competitive landscape: ECZ Past Papers, Papers and Quizzes, PadhAI, Quizlet

### Tertiary (LOW confidence)
- Sudanese copyright enforcement posture: inferred from ecosystem behavior
- Arabic OCR accuracy on scanned exam papers: needs empirical validation
- Gemini LaTeX formatting reliability: known issues in Google support threads

---
*Research completed: 2026-04-11*
*Ready for roadmap: yes*
