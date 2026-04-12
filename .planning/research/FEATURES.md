# Feature Landscape

**Domain:** Exam-aligned AI study app with past papers library (Sudan Certificate / الشهادة السودانية)
**Researched:** 2026-04-11
**Milestone:** v1.1 Exam Alignment & Past Papers

---

## Table Stakes

Features students expect from an exam-prep past papers library. Missing = product feels broken or incomplete compared to free alternatives (hussamabdin.com/edsudan, Past Papers ZM, ECZ Past Papers).

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Browse papers by subject + year** | Already exists in v1.0. Students filter by their academic path (sciences/arts). Every past paper app has this. | Low (exists) | Current page has subject pills + year buttons. Works. No changes needed. |
| **Direct PDF download** | Students download papers to study offline. Current `file_url` links to Google Drive `uc?export=download`. Every competitor offers this. | Low (exists) | Existing `file_url` column and download icon handle this. Verify Drive links still work after new batch upload. |
| **Solution/answer availability indicator** | Students need to know which papers have solutions before downloading. Frustrating to download a paper and discover there is no answer sheet. | Low | `solution_url` column exists in schema but is NULL for all 36 seed papers. Surface it in UI: show a badge or separate download button when `solution_url` is populated. |
| **AI-generated solutions for papers without official answers** | The core differentiator of v1.1. Free sites offer raw papers; Dof3a provides step-by-step AI solutions. Students specifically requested this. | High | New API endpoint. Takes a paper's ingested chunks, generates a structured walkthrough per question. Must handle math (KaTeX), Arabic text, and varied question formats. See detailed spec below. |
| **French bilingual format (Arabic instructions + French content)** | Students reported this is broken. French is an L2 subject in Sudan -- teachers explain grammar in Arabic, give exercises in French. Current `instructionOverride` in prompts exists but quizzes still produce wrong output. | Medium | Root cause is twofold: (a) no French RAG content ingested, so quizzes use generic Gemini knowledge; (b) quiz prompts do not enforce bilingual output format at the question JSON level. See detailed spec below. |
| **Quiz topic alignment with real exam patterns** | Students say quizzes ask "wrong topics." Without ingested exam papers, quizzes draw from textbook RAG or generic Gemini knowledge, which drifts from actual exam patterns. | Medium-High | Two-pronged: (1) Ingest past papers into RAG so quiz generation draws from real exam content; (2) Validate generated question `topic` fields against `SUBJECT_CURRICULUM_MAP.keyTopics`. The `topic` field exists on generated questions but is not validated. |
| **More years of past papers** | Current seed data: 36 papers across 3 years (2020-2022) covering ~12 of 17 subjects. hussamabdin.com has 680+ exams across 23 years. Students want breadth. | Low-Medium | Data ingestion task. Download from hussamabdin.com, save to Google Drive, insert into `exam_papers` table via Colab. Not a code feature -- pipeline work. |
| **Paper + solution paired view** | When a paper has a solution (official or AI-generated), show them together on the same card with separate download/view buttons. | Low | UI change to existing exams page. Two buttons per card: "Paper" and "Solution" (or "AI Solution" with distinct styling). |

## Differentiators

Features that set Dof3a apart from free paper repositories. Not expected but high-value for retention.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| **"Practice this paper" quiz mode** | Student picks a past paper, AI generates a timed quiz that mirrors that paper's question structure and topics. Active practice with grading, not passive downloading. | High | Combines existing quiz generation with paper-specific RAG retrieval. Use ingested paper chunks as primary context. Match the paper's format (e.g., physics Section A: short questions, Section B: multi-step problems) via `SUBJECT_CURRICULUM_MAP.examFormat`. |
| **Topic frequency analysis** | Show students which topics appear most across past papers per subject. "Magnetic fields appeared in 8/10 physics papers." Helps prioritize revision. | Medium | Requires topic tagging on ingested paper chunks at ingest time. Classify chunks against `keyTopics` from curriculum map. Store as metadata. Display as a frequency list per subject on the exams or dashboard page. |
| **"Explain this question" chat deep-link** | From the exams page, student taps a question they do not understand and opens an AI chat with that paper's context pre-loaded. | Medium | Deep link from exams page to chat with `subjectId` and paper chunk context. Requires the paper to be ingested into RAG first. Create a new chat session with pre-loaded context from the paper's chunks. |
| **Quiz difficulty calibration** | Use `avg_quiz_score` from `subject_progress` to adjust difficulty. Student at 90% gets harder questions; student at 40% gets foundational ones. | Medium | Prompt engineering -- pass score data into quiz generation prompt. Difficulty instruction exists ("vary easy/medium/hard") but is not personalized. Add a `difficulty_bias` parameter to the quiz generation API. |
| **Exam countdown widget** | Days until the Sudan Certificate exam. Suggest which subjects to focus on based on quiz scores and time remaining. | Low | Simple date countdown on dashboard. Pair with `subject_progress.avg_quiz_score` to recommend weakest subjects. The exam date for 2024-2025 was February 2026; next cycle date would need to be configurable in the Supabase config table. |
| **Paper OCR quality indicator** | Past papers are scanned PDFs. Some have poor scan quality. Flag papers where ingested chunks have low OCR confidence. | Low | Track confidence during Colab ingestion. Store as metadata on `documents` or `chunks`. Surface as a warning badge on the exams page for low-quality papers. |

## Anti-Features

Features to explicitly NOT build for v1.1.

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| **In-app PDF viewer/reader** | Heavy JS bundle cost. Browser PDF rendering works. Students on mobile prefer their native PDF viewer. Every KB of JS matters on Sudanese internet connections. The Papers & Quizzes app built a PDF viewer -- it is their primary complaint category in reviews (slow, buggy). | Keep `<a href={file_url} target="_blank">` to open in browser. Add `download` attribute for direct save. |
| **User-uploaded papers** | Quality control nightmare. Copyright risk. Moderation burden. Spam vector. Opens file-upload security surface (malicious PDFs, oversized files). | Curate papers exclusively via the admin Colab pipeline. Only admin-vetted papers enter the system. |
| **Social features (comments, ratings, study groups)** | Scope creep. Does not solve exam alignment. Requires content moderation. Distracts from the focused single-player study experience. | Keep Dof3a as an individual study tool. Students share papers via existing download links. |
| **Gamification (badges, streaks, leaderboards)** | Superficial engagement metrics that do not improve learning outcomes for exam-focused students. Engineering effort better spent on content quality and AI accuracy. | Use `subject_progress` for the student's own progress tracking. No competitive elements. |
| **Offline/PWA mode** | Service workers add complexity. Papers are already downloadable PDFs for offline use. AI features (chat, quiz, solutions) are inherently online. Offline mode would be a hollow shell. | Ensure paper downloads work reliably. Consider `download` attribute on links. |
| **Auto-translation of papers** | Translating Arabic exam papers to English loses curriculum-specific terminology and question phrasing nuance. French L2 papers must stay French with Arabic instructions (the pedagogical convention), not be machine-translated. | Provide AI solutions in the appropriate bilingual format for each subject. Keep original papers untranslated. |
| **Full-text search across papers** | Requires OCR of every paper into searchable text. OCR quality on scanned Arabic PDFs is unreliable (especially handwritten solutions). Students browse by subject/year, not keyword. | Keep subject + year filter (current UX). Papers ingested into RAG serve AI features, but raw OCR text is not exposed to students as a search interface. |
| **Real-time solution generation (streaming)** | Generating a full paper solution via streaming SSE adds complexity. Solutions should be pre-generated and cached. Students do not need to watch the solution appear character by character -- they need it ready when they click. | Generate solutions asynchronously (background job or on first request), cache in DB, serve as static content on subsequent views. |

## Feature Dependencies

```
Ingest past papers into RAG (DATA FOUNDATION -- everything depends on this)
  |
  +--> AI-generated solutions (needs paper chunks as generation context)
  +--> Quiz topic alignment (needs real exam content in RAG for exemplars)
  +--> "Practice this paper" mode (needs paper-specific chunks)
  +--> "Explain this question" chat (needs paper context for pre-loading)
  +--> Topic frequency analysis (needs topic-tagged chunks from papers)

French RAG content ingestion (PARALLEL DATA TASK)
  |
  +--> French bilingual quiz fix (needs French content for accurate questions)
  +--> French bilingual chat fix (needs French content for accurate responses)

Solution URL population in DB (PARALLEL DATA TASK)
  |
  +--> Paper + solution paired view (needs solution_url or ai_solution data)
  +--> Solution availability indicator (needs solution presence data)

More papers from hussamabdin.com (PARALLEL DATA TASK)
  |
  +--> All of the above benefit from larger paper corpus
```

## MVP Recommendation

### Phase 1: Data Foundation (must complete first -- everything downstream depends on it)

1. **Download + catalog papers from hussamabdin.com** -- expand from 36 to 100+ papers. Prioritize: all 17 subjects, at least 3 years each, include papers with official model answers (hussamabdin.com pairs questions with answers). Save to Google Drive. Insert into `exam_papers` with `subject_id`, `year`, `title`, `file_url`, and `solution_url` (where official answers exist).
2. **Ingest past papers into RAG via Colab** -- OCR the PDFs, chunk, embed with 768-dim vectors, store in `chunks` table. This unlocks AI solutions, quiz alignment, and chat quality improvements.
3. **Ingest French curriculum content** -- get French textbook materials into RAG. Without this, French quizzes/chat will continue falling back to generic Gemini knowledge regardless of prompt fixes.

### Phase 2: Core v1.1 Features (the deliverables students will see)

4. **French bilingual format fix** -- enforce Arabic instructions + French content at the question output level in quiz, chat, and study guide prompts. Add `languageFormat: "bilingual-ar-fr"` to the French subject curriculum metadata. Apply format instructions specifically in the quiz JSON schema and study guide template.
5. **AI-generated solutions API** -- new endpoint. Retrieve paper chunks from RAG, generate step-by-step solution, cache in DB. Render as Markdown with KaTeX. Show on exams page alongside paper download.
6. **Quiz topic alignment** -- validate `topic` fields against `keyTopics`. Add topic distribution instructions to prompts. Weight toward high-frequency exam topics.
7. **Exams page UI refresh** -- solution availability badges, paired paper+solution buttons, paper count per subject, better empty states for subjects with no papers yet.

### Defer to v1.2+

- "Practice this paper" mode (needs v1.1 foundation to be solid first)
- Topic frequency analysis (needs sufficient paper volume + topic tagging infrastructure)
- Quiz difficulty calibration (needs user base with quiz score history)
- Exam countdown / study planner (nice-to-have, not blocking for exam alignment goal)

---

## Detailed Specification: French Bilingual Format

### Context

French is an L2 (second foreign language) elective in the Sudan Certificate arts path. The pedagogical convention -- confirmed by the existing `instructionOverride` in `SUBJECT_CURRICULUM_MAP.french` and consistent with Arabic/French code-switching research in North African education (Morocco, Algeria, Sudan) -- is:

**Instructions, explanations, and grammar rules in Arabic. Examples, exercises, vocabulary, and answers in French.**

This mirrors the real Sudan Certificate French exam structure:
- Question 1 (Grammar, 30 marks): MCQ and verb conjugation -- instructions in Arabic, content in French
- Question 2 (Reading Comprehension, 40 marks): 4 French documents with Arabic-framed comprehension questions
- Question 3 (Composition, 30 marks): Form filling (20 marks) + short text writing (10 marks) -- instructions in Arabic, student writes in French

### How this manifests across features

**Chat responses:**
- Student asks in Arabic or French; AI explains grammar rules in Arabic, gives examples in French
- Pattern: "قاعدة: [Arabic explanation of grammar rule]\nExemple: [French example sentence]\nتمرين: [French exercise with Arabic instruction]"
- The existing `instructionOverride` already describes this pattern. It works when RAG has French content. Without RAG content, Gemini defaults to all-Arabic or all-French.

**Quiz generation (the broken part):**
- Question stem (instructions): Arabic. E.g., "اختر الإجابة الصحيحة:" or "صرّف الفعل في الزمن الماضي المركب:"
- Question content (the French material to work with): French. E.g., "Je ___ (aller) au marche hier."
- MCQ options: French
- Correct answer: French
- Explanation: Arabic with French terms. E.g., "الإجابة الصحيحة هي 'suis alle' لأن الفعل aller يُصرّف مع etre في الماضي المركب."

**Study guides:**
- Section headings and grammar explanations: Arabic
- Vocabulary tables, example sentences, conjugation charts: French
- Pattern: heading in Arabic, then content block mixing Arabic explanations with French examples

**AI solutions for French papers:**
- Paper questions are in French
- Solution walkthrough: Arabic step-by-step reasoning with French answers
- E.g., "السؤال يطلب تصريف الفعل avoir في الحاضر. التصريف الصحيح هو: j'ai, tu as, il/elle a, nous avons, vous avez, ils/elles ont"

### Implementation approach

1. Add `languageFormat?: "monolingual-ar" | "monolingual-en" | "bilingual-ar-fr" | "bilingual-ar-en"` field to `SubjectCurriculumMeta` in `prompts.ts`
2. Set `languageFormat: "bilingual-ar-fr"` for French, `"bilingual-ar-en"` for English/English Literature, `"monolingual-ar"` for all others
3. In `buildQuizPrompt()`: when `languageFormat` is `"bilingual-ar-fr"`, inject format-specific instructions into the JSON schema section: "question field must have Arabic instruction text followed by French content. options must be in French. explanation must be in Arabic with French terms."
4. In `buildChatSystemPrompt()`: the existing `instructionOverride` already handles this -- no change needed for chat
5. In `buildStudyGuidePrompt()`: inject bilingual format instructions for French

### What NOT to do

- Do not add a separate "French mode" toggle in the UI. The bilingual format should activate automatically based on `subjectId === "french"`.
- Do not attempt to split question text into separate Arabic and French fields in the database schema. Keep it as a single `question_text` string. The bilingual formatting is a prompt concern, not a data model concern.
- Do not use separate Arabic and French system prompts. Use the same prompt with the `instructionOverride` injected contextually.

---

## Detailed Specification: AI-Generated Solutions

### Architecture

1. **Trigger:** Student views a paper on the exams page and clicks "View AI Solution"
2. **Check cache:** Query `exam_solutions` table for this paper. If `status === 'complete'`, serve cached content.
3. **Generate on demand (first request):** Set status to `'generating'`, retrieve paper's chunks from `chunks` table via `document_id`, build solution prompt, call Gemini, store result, set status to `'complete'`.
4. **Display:** Render Markdown content with KaTeX math support using the existing `MathMarkdown` component.
5. **Error handling:** If generation fails, set status to `'failed'`. Show "Solution unavailable" message. Allow retry.

### New API endpoint: `GET /api/exams/[id]/solution`

```
Response (cached):
{ solution: { content: "...", status: "complete", generatedAt: "..." } }

Response (generating):
{ solution: { status: "generating" } }  // client polls or shows spinner

Response (no paper chunks):
{ solution: null, reason: "paper_not_ingested" }
```

### Solution generation prompt design

- Structure output by question number to match paper layout: "## السؤال 1 / Question 1", "## السؤال 2 / Question 2", etc.
- For calculation questions: provide law/formula, substitution, step-by-step working, final answer with units. All math in KaTeX.
- For MCQ: state correct answer, explain why it is correct, briefly explain why other options are wrong.
- For short answer: provide the model answer, cite relevant curriculum concept.
- For essay: provide a model answer outline with key points that would earn full marks.
- Handle bilingual papers: French papers get Arabic explanations + French answers; English papers get English throughout.
- Include disclaimer: "هذا الحل تم إنشاؤه بواسطة الذكاء الاصطناعي. راجع مع أستاذك للتأكد." ("This solution was AI-generated. Verify with your teacher.")

### Cost control

- Generate once per paper, cache forever (paper content does not change)
- Rate limit: max 1 concurrent solution generation per user (prevent a user triggering 50 simultaneous generations)
- Prioritize papers for popular subjects (physics, math, chemistry) if doing batch pre-generation
- Solution generation counts against daily usage limits (same category as guide generation)
- Estimated cost: ~2000-4000 input tokens (paper chunks) + ~3000-5000 output tokens (solution) per paper = roughly 1 Gemini call per paper

### Proposed schema addition

```sql
create table public.exam_solutions (
  id uuid primary key default extensions.uuid_generate_v4(),
  exam_paper_id uuid not null references public.exam_papers on delete cascade unique,
  content text not null,
  generation_model text not null default 'gemini',
  status text not null default 'pending'
    check (status in ('pending', 'generating', 'complete', 'failed')),
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.exam_solutions enable row level security;
create policy "Exam solutions readable by authenticated users"
  on public.exam_solutions for select to authenticated using (true);
```

---

## Detailed Specification: Quiz Topic Alignment

### Problem diagnosis

Current quiz generation has three failure modes producing "wrong topics":

1. **No RAG content for subject** -- falls back to `contextTexts = ["Create questions about [subject]..."]` generic instruction. Gemini generates from its general knowledge, which may not match the specific Sudanese curriculum.
2. **RAG content from textbooks only** -- questions match textbook topics but not the exam's question patterns, formatting, or topic weighting. A textbook chapter on "introduction to waves" gets equal weight as "magnetic fields" even though magnetic fields appears 3x more often in real exams.
3. **No topic validation** -- the `topic` field on generated questions is declared by the LLM but never validated against known curriculum topics. Gemini may invent topic names that do not match `keyTopics`.

### Fix approach (ordered by impact)

**1. Ingest past papers into RAG (highest impact, prerequisite)**

This is the single most impactful change. With real exam questions in the vector store, `retrieveRelevantChunks()` will return actual past exam questions as context, and Gemini will generate questions that match real exam patterns. Current state: 0 past paper chunks in RAG.

**2. Topic distribution enforcement in prompts (medium impact, easy)**

Current quiz prompt says "Create {count} questions" without specifying topic distribution. Add explicit instructions:

"Distribute questions across these exam topics: {keyTopics.join(', ')}. Each topic should have at least 1 question. Prioritize topics marked as high-frequency."

Use `SUBJECT_CURRICULUM_MAP[subject].keyTopics` to populate this.

**3. Post-generation topic validation (medium impact, easy)**

In `quiz-validator.ts`, add a check: if the generated question's `topic` field does not fuzzy-match any entry in `keyTopics`, flag it. Options: reject the question (strict) or log a warning (permissive). Recommend permissive mode initially to gather data on how often Gemini diverges from expected topics.

**4. Exam format structure enforcement (lower impact, medium effort)**

Use `SUBJECT_CURRICULUM_MAP[subject].examFormat` to generate section-structured quizzes instead of flat question lists. For physics: "Section A (40%): 6 short questions. Section B (60%): 4 multi-step calculation problems." This would require frontend changes to render sections, so defer to after topic alignment is working.

### Existing infrastructure that supports this

- `SUBJECT_CURRICULUM_MAP` with `examFormat`, `keyTopics`, `textbookStructure`, `pedagogicalNotes` per subject -- already covers all 17 subjects with detailed exam structure data
- `SUBJECT_FORMAT_MAP` with question type distribution per subject -- already correctly maps subjects to MCQ/short_answer/essay/calculation ratios
- `quiz-validator.ts` with quality filtering -- already rejects orphan references, metadata questions, bad MCQ options
- `calculateFormatCounts()` for type distribution -- already ensures proper MCQ/non-MCQ ratios
- `buildQuizPrompt()` with `{subject_section}` placeholder -- already injects subject-specific context

### What is missing

- Past paper content in RAG vectors (the critical data gap)
- Topic distribution instruction in quiz prompt template (trivial prompt addition)
- Topic name validation in `quiz-validator.ts` (small code addition)
- Exam-frequency weighting on topics (needs topic-tagged paper chunks -- Phase 2+ feature)

---

## Complexity Budget

| Category | Count | Estimated Effort |
|----------|-------|-----------------|
| Data foundation (papers + ingestion) | 3 tasks | 2-3 days (mostly Colab pipeline work) |
| Table stakes (code features) | 5 features | 3-5 days |
| Differentiators (nice-to-have) | 6 features | Deferred to v1.2+ except as time allows |
| **Total for v1.1** | **8 deliverables** | **5-8 days** |

## Sources

- **hussamabdin.com/edsudan/** -- primary past papers source. 680+ exams, 23 academic years, paired questions/model answers, PDF format, smart filtering by subject/year/state. Covers all Sudan Certificate subjects including French, Family Science, Arts & Design (currently missing from Dof3a's seed data).
- **Codebase inspection** -- `src/lib/rag/prompts.ts` (curriculum metadata, French instructionOverride), `src/lib/quiz-types.ts` (format mapping), `src/lib/quiz-validator.ts` (quality filtering), `src/app/(authenticated)/exams/page.tsx` (current UI), `src/app/api/exams/route.ts` (current API), `src/app/api/quiz/generate/route.ts` (quiz generation flow), `supabase/schema.sql` (data model), `supabase/seed-exam-papers.sql` (current 36 papers across 2020-2022)
- **Arabic/French code-switching research** -- HAL archives (French/Algerian Arabic classroom code-switching), Moroccan classroom studies on L1/L2 instruction patterns. Confirms that the Arabic-instructions + French-content pattern is the standard pedagogical approach for teaching French as L2 in Arabic-speaking countries. Students and teachers prefer code-switching over monolingual instruction for L2 subjects.
- **Past paper app landscape** -- ECZ Past Papers (Zambia), Past Papers ZM, Papers & Quizzes, Board Exam Solutions (India CBSE), Past Papers SA (South Africa NSC). Common features: browse by subject/year, download PDF, paired solutions. AI features (solutions, quizzes from papers) are the 2025-2026 differentiator.
- **AI study app landscape 2026** -- Quizlet (Expert Solutions, Learn mode), Mindgrasp (auto-generated quizzes from content), PadhAI (meaning-based PYQ search, answer evaluation), Answer.AI (step-by-step solutions). Confirm that AI solution generation and exam-pattern quiz generation are current SOTA differentiators.

## Confidence Assessment

| Area | Confidence | Rationale |
|------|------------|-----------|
| Table stakes features | HIGH | Based on direct codebase analysis + existing schema + student feedback from PROJECT.md |
| French bilingual format | HIGH | Existing `instructionOverride` confirms the pattern; code-switching research validates the pedagogical approach; root cause (no RAG content + no output-level enforcement) is clear from code inspection |
| AI solutions architecture | MEDIUM-HIGH | Architecture is straightforward (retrieve chunks, prompt, cache). Uncertainty is in OCR quality of scanned Arabic PDFs -- may need human review of generated solutions for accuracy |
| Quiz alignment approach | MEDIUM-HIGH | `SUBJECT_CURRICULUM_MAP` already has the right data. Main risk is that topic validation via fuzzy matching may be fragile for Arabic topic names. May need exact-match against a normalized topic list. |
| Paper ingestion pipeline | MEDIUM | Depends on hussamabdin.com PDF quality and Colab OCR pipeline (tesseract.js for Arabic OCR). Arabic OCR accuracy varies significantly with scan quality. Budget time for manual quality review of ingested content. |
| Differentiator features | MEDIUM | "Practice this paper" and topic frequency are well-defined but untested in this codebase. Complexity estimates may be optimistic. |
