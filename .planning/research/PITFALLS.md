# Domain Pitfalls

**Domain:** Past paper libraries, AI-generated exam solutions, exam-aligned quizzes, and bilingual French content for a Sudanese Certificate education app
**Researched:** 2026-04-11
**Milestone:** v1.1 Exam Alignment & Past Papers

---

## Critical Pitfalls

Mistakes that cause rewrites, data loss, student harm, or cost blowouts.

### Pitfall 1: Google Drive Download Links Break Silently

**What goes wrong:** The existing `exam_papers` table stores Google Drive `uc?export=download` URLs for all 36 past papers (see `seed-exam-papers.sql`). These links break without warning when: (a) Google changes the download endpoint (already happened -- migrated to `drive.usercontent.google.com`), (b) files exceed ~40MB and trigger a virus scan confirmation page instead of downloading, (c) the Drive account owner's storage quota is exceeded or the account is suspended, or (d) Google rate-limits downloads from a single file ID when many students download simultaneously.

**Why it happens:** The `uc?export=download` URL format is undocumented and unofficial. Google has already changed the endpoint once (to `drive.usercontent.google.com/download`). The current seed SQL uses the old format. For files over ~100MB, Google returns an HTML confirmation page instead of the file binary, which means the browser shows an HTML page when students click "Download."

**Consequences:** Students click "Download" and get nothing, an HTML error page, or a virus scan warning. Since the app stores only `file_url` with no fallback, broken links mean the entire past papers feature is dead. There is no health check, no monitoring, and no way to know links are broken until students report it. Student trust in the app erodes immediately -- a past papers library that does not deliver papers is worse than no library at all.

**Prevention:**
- Do NOT rely on Google Drive direct download links as the primary download mechanism in production. Use them only as the upstream source for ingestion.
- Host paper PDFs in Supabase Storage (1 GB free tier). Each Sudan Certificate paper is typically 2-10 pages (500KB-3MB). With 36 papers across 3 years, total storage is approximately 30-60MB -- well within the 1GB free limit.
- If Supabase Storage is not viable, use a Vercel API route that proxies the download: `/api/papers/[id]/download` fetches from Drive server-side and streams to the client. This hides the fragile Drive URL from the user and allows retry logic with the `confirm=t` parameter for large files.
- Add a `storage_provider` column to `exam_papers` (enum: `google_drive`, `supabase_storage`, `external_url`) so migration between providers is a data change, not a code change.
- Implement a periodic health check (a Supabase edge function or manual script) that HEAD-requests each `file_url` and flags broken links.

**Detection:** Open the app's past papers page and click every download link. If any link opens a Google Drive HTML page instead of downloading a PDF, the link format is stale.

**Warning signs during development:** Tests pass locally because Drive links work from your IP, but fail for users in Sudan due to Google's regional rate limiting or network restrictions.

**Phase:** Must be addressed in the first phase when building the papers library UI. The storage strategy determines everything else.

**Confidence:** HIGH -- the `seed-exam-papers.sql` file uses `docs.google.com/uc?export=download` URLs confirmed to be fragile. Google Drive issue tracker confirms the endpoint change (issue #319531488).

---

### Pitfall 2: AI-Generated Exam Solutions Contain Wrong Answers Students Trust

**What goes wrong:** The milestone plans AI-generated solutions for papers without official solutions. Gemini generates confident, well-formatted answers that are mathematically wrong, use the wrong formula, skip steps, or apply concepts from a different curriculum. Students memorize these wrong answers and reproduce them in the real exam.

**Why it happens:** Gemini (and all LLMs) hallucinate on multi-step math and physics problems. Research shows AI-generated exam answers contain errors that students would not make -- applying formulas incorrectly, dropping negative signs, misinterpreting Arabic scientific terms, or confusing Sudanese curriculum conventions with other countries' curricula. The existing quiz generation already mitigates this with a `validateQuestions()` post-filter, but solution generation is a harder problem: there is no automated way to check if a 5-step physics derivation is correct.

**Specific risks for Dof3a:**
- **Math/Physics calculations:** Gemini may produce plausible-looking but wrong intermediate steps. A sign error in a physics calculation (e.g., force direction) produces an answer that looks correct but is 100% wrong.
- **Chemistry equations:** Gemini may generate unbalanced equations or incorrect organic chemistry reaction mechanisms specific to the Sudanese curriculum.
- **Arabic mathematical terminology:** The model may confuse Arabic math terms (e.g., using Egyptian Arabic terminology instead of Sudanese curriculum terminology).
- **French subject solutions:** Generating solutions in the bilingual Arabic+French format required for French exams compounds the error risk -- grammatical errors in French answers that a Sudanese teacher would catch but Gemini does not.

**Consequences:** Students trust AI solutions because the app is their study assistant. Wrong solutions directly cause wrong exam answers. Unlike a quiz (which is practice), an "official solution" carries implied authority. This is the highest student-harm risk in the milestone.

**Prevention:**
- Mark ALL AI-generated solutions with a prominent, untoggleable disclaimer: "This solution was generated by AI and may contain errors. Verify with your teacher." Do not bury this in small text.
- Add a `solution_source` column to `exam_papers`: `official` | `ai_generated` | `community`. Display the source prominently in the UI. Students must know which solutions are verified.
- For math/physics/chemistry, use chain-of-thought prompting with explicit step validation: prompt Gemini to first state the law/formula, then substitute values, then compute. This makes errors more detectable.
- Implement a "Report Error" button on each AI solution. Store reports in a `solution_reports` table. Prioritize fixing solutions that multiple students flag.
- Do NOT generate solutions for all papers at build time. Generate on-demand when a student requests a solution, and cache the result. This avoids publishing 36 papers worth of unchecked solutions on day one.
- Consider having a small group of volunteer teachers (or the project maintainer) verify AI solutions for the most popular subjects (Math, Physics, Chemistry) before publishing.

**Detection:** After generating a solution for a math or physics paper, manually solve 2-3 questions from the paper yourself and compare. If the AI answer differs, investigate which is wrong.

**Warning signs during development:** The AI solution "looks right" but you did not actually verify the calculation. This is the most dangerous state.

**Phase:** Must have the disclaimer and source-tracking from the very first implementation. Error reporting can follow in a later phase. Manual verification of high-stakes subjects should happen before launch.

**Confidence:** HIGH -- AI math error rates are well-documented. Penn State research shows faculty can create exam questions that AI consistently answers incorrectly. Gemini's known LaTeX formatting issues compound this.

---

### Pitfall 3: Exam Paper Ingestion Corrupts RAG Quality

**What goes wrong:** Ingesting past exam papers into the RAG pipeline (a milestone goal) contaminates the knowledge base. The RAG retriever returns exam questions as "context" when students ask study questions, and the AI then parrots exam questions instead of explaining concepts. Quiz generation pulls exam questions as context and regenerates the same questions verbatim -- students think they are getting fresh practice but are just memorizing past papers without understanding.

**Why it happens:** The current ingestion pipeline (`scripts/ingest.ts`) treats all documents identically: extract text, chunk, embed, store. Exam papers have a fundamentally different structure from textbooks -- they contain questions, not explanations. When a student asks "explain electromagnetic induction," the retriever may return a 2021 physics exam question about electromagnetic induction (high similarity!) instead of the textbook explanation. The `match_chunks()` function uses pure cosine similarity with no document-type weighting.

**Specific corruption scenarios:**
- **Quiz recycling:** `quiz/generate/route.ts` retrieves chunks and asks Gemini to generate questions from them. If the chunks ARE exam questions, Gemini produces near-copies of past exam questions. The `validateQuestions()` filter has no "duplicate past paper question" check.
- **Chat quality degradation:** A student asks "What is Ohm's law?" The retriever returns a past paper chunk: "Question 3: A circuit has resistance 5 ohms..." The AI then discusses this specific question instead of explaining Ohm's law conceptually.
- **Embedding space pollution:** 768-dim embeddings for exam questions and textbook explanations overlap heavily (same topics, same terms). Adding papers to the same vector space dilutes retrieval precision for textbook content.

**Consequences:** The core value proposition ("accurate, curriculum-aligned answers powered by RAG") degrades. Students get worse answers after papers are ingested than before.

**Prevention:**
- Store exam paper chunks with `file_type = 'exam_paper'` in the `documents` table (distinct from `textbook` and `exam_guide`).
- Add a `file_type` filter to `match_chunks()`: for chat and quiz generation, exclude `exam_paper` chunks by default. Only include them when the user explicitly asks about past paper questions (e.g., "Explain question 3 from the 2021 physics exam").
- Create a separate retrieval function `retrievePastPaperChunks()` that only searches exam paper documents, used exclusively for generating AI solutions.
- If ingesting papers into the same `chunks` table, add a `document_type` column to `chunks` for efficient filtering. The current schema has no such column -- adding one requires a migration.
- Better approach: do NOT embed exam papers into the same vector space. Store exam paper text in a separate `exam_paper_content` table without embeddings. Use it only for AI solution generation via direct text injection (not RAG retrieval).

**Detection:** After ingesting papers, ask the chat "What is Newton's second law?" If the response references "as shown in the 2022 physics exam, question 4" instead of explaining F=ma from the textbook, contamination has occurred.

**Warning signs during development:** Quiz generation produces questions that are suspiciously similar to past exam questions.

**Phase:** The ingestion strategy MUST be decided before any papers are ingested. Retroactively separating exam paper chunks from textbook chunks is painful. This is a design decision, not an implementation detail.

**Confidence:** HIGH -- verified from codebase: `match_chunks()` has no document-type filter, `retrieveRelevantChunks()` passes only subject_id, and the chunker treats all input identically.

---

### Pitfall 4: French Bilingual Prompts Produce Pure Arabic or Pure French Output

**What goes wrong:** The French subject requires a specific bilingual format: Arabic instructions with French content (vocabulary, grammar examples, texts). The current `instructionOverride` in `SUBJECT_CURRICULUM_MAP.french` describes this pattern, but Gemini inconsistently follows it. The AI produces either: (a) all-Arabic responses that translate French terms into Arabic (useless for a French exam), (b) all-French responses that students cannot understand (their French level is beginner), or (c) correct bilingual format for the first response but drifts to pure Arabic in subsequent messages.

**Why it happens:** The `instructionOverride` for French is a single paragraph in the system prompt. Gemini's instruction following degrades with complex bilingual constraints, especially when the Arabic system prompt is thousands of tokens long. The model defaults to Arabic (the dominant language in the prompt) or switches to full French when the student's question is in French. There is no enforcement mechanism -- unlike the quiz validator which checks generated output, chat responses are streamed directly with no post-processing.

**Specific failure modes:**
- Student asks in Arabic about French grammar: AI responds entirely in Arabic, translating French terms, defeating the purpose.
- Student asks in French: AI responds entirely in French, which is too advanced for Year 12 beginner-level students.
- Quiz generation for French: Questions are generated in Arabic with French words transliterated into Arabic script instead of using actual French text.
- The `getPromptLanguage()` function returns `"ar"` for French (since it is not in `ENGLISH_SUBJECT_SLUGS`), so the Arabic prompt template is used. But the French subject needs a third template -- neither the Arabic nor English templates work.

**Consequences:** The French subject is the most-requested fix (PROJECT.md: "Student feedback: French exams should be bilingual"). If the bilingual format does not work reliably, the most vocal user demand goes unaddressed despite code changes.

**Prevention:**
- Create a dedicated French prompt template (not just an `instructionOverride` appended to the Arabic template). The French template should use explicit markup:
  ```
  ## Format rules:
  - Write instructions and explanations in Arabic
  - Write French vocabulary, grammar examples, and text passages in French
  - Mark language switches clearly: use **bold** for French terms within Arabic text
  ```
- Add `"french"` to a `BILINGUAL_SUBJECT_SLUGS` set and route it to the French-specific template in all prompt builders (chat, quiz, study guide, grading).
- For quiz generation, add a post-validation check: French quizzes MUST contain at least one French text string (simple regex: `/[a-zA-Z]{3,}/` matches Latin text). If the quiz is pure Arabic, regenerate.
- Test with 5 specific French exam scenarios: grammar question in Arabic, reading comprehension in French, vocabulary translation, verb conjugation, and short essay. Verify bilingual output for each.
- Add few-shot examples to the French prompt showing the expected bilingual format. Few-shot examples are much more effective than instructions alone for format compliance.

**Detection:** Generate a French quiz and check if any question contains actual French text. If all questions are in Arabic (or Arabic transliteration of French), the prompt is failing.

**Warning signs during development:** The French subject "works" in testing because you test with simple questions. Complex questions (reading comprehension, essay writing) reveal the format breakdown.

**Phase:** This is a distinct phase from general quiz alignment. French bilingual format should be built and tested independently before merging with the quiz alignment work.

**Confidence:** HIGH -- the `instructionOverride` mechanism exists but is a weak signal (one paragraph in a 400+ line prompt). Verified that no French-specific prompt template exists in `prompts.ts` or `prompts-i18n.ts`.

---

## Moderate Pitfalls

### Pitfall 5: Supabase Free Tier Storage Exhaustion from PDF Files

**What goes wrong:** Storing past paper PDFs in Supabase Storage (the recommended fix for Pitfall 1) consumes the 1GB free tier limit. With 36 papers today, storage is ~60MB. But the milestone plans to expand the library, and each year adds 17+ new papers. Additionally, if AI-generated solutions are stored as PDFs (for download), storage doubles. The 500MB database limit is also at risk: each chunk with a 768-dim vector embedding consumes ~3KB, and ingesting 36 exam papers could add 5,000+ chunks (~15MB of embeddings).

**Why it happens:** Supabase free tier has hard limits: 1GB file storage, 500MB database (which includes the pgvector embeddings). The current database already contains textbook chunks (25 textbooks worth). Adding exam paper chunks may push the database over 500MB, triggering read-only mode where NO writes are possible -- including chat messages, quiz results, and usage tracking.

**Consequences:** The database goes read-only mid-exam-season. Students cannot save quizzes, chat history, or progress. The app appears broken with cryptic error messages. Recovery requires either deleting data (losing student progress) or upgrading to the paid tier ($25/month).

**Prevention:**
- Calculate storage budget BEFORE ingesting papers:
  - Check current database size: Supabase Dashboard > Database > Reports
  - Estimate per-paper storage: ~50 chunks/paper * 3KB/chunk = 150KB per paper (embeddings) + text content
  - 36 papers * 150KB = ~5.4MB additional embeddings. This is manageable.
  - But monitor total database size including WAL logs (which can be 2-3x the data size)
- For PDF file storage, use Supabase Storage with aggressive optimization:
  - Compress PDFs before upload (most scanned papers are unoptimized)
  - Set a file size limit (reject papers >5MB -- most should be <2MB)
  - Use Supabase Storage's built-in CDN for efficient delivery
- Set a Supabase usage alert at 80% of limits. The free tier provides email notifications when approaching quotas.
- If approaching limits, migrate PDF storage to Google Cloud Storage (free tier: 5GB) or Cloudflare R2 (free tier: 10GB), keeping Supabase only for database.
- As a fallback, keep Google Drive links as a backup storage provider. If Supabase Storage is full, new papers use Drive links.

**Detection:** Check Supabase dashboard after ingestion. If database usage exceeds 400MB, you have a 100MB buffer before read-only mode.

**Warning signs during development:** Ingestion script takes unusually long or fails silently near the end of a batch.

**Phase:** Storage planning should happen BEFORE any ingestion work. Calculate the budget, set alerts, and have a fallback plan.

**Confidence:** HIGH -- Supabase free tier limits confirmed: 1GB file storage, 500MB database. The pgvector embedding overhead is well-understood.

---

### Pitfall 6: Quiz Topic Drift After Exam Paper Ingestion

**What goes wrong:** The quiz generation system uses `SUBJECT_CURRICULUM_MAP.keyTopics` to constrain questions to syllabus topics (via the `off_syllabus` rejection in `quiz-validator.ts`). But past exam papers may contain questions on topics NOT in the current `keyTopics` list -- either because the curriculum has evolved or because `keyTopics` is an incomplete representation of the full syllabus. After ingesting papers, the retriever returns paper chunks containing topics outside `keyTopics`, Gemini generates questions on those topics, and the validator rejects them. This causes high rejection rates, fewer valid questions, and sometimes complete quiz generation failure ("All generated questions were rejected by quality filter").

**Why it happens:** The `keyTopics` array is a manually curated list of 5-7 topics per subject (see `SUBJECT_CURRICULUM_MAP`). The real Sudan Certificate syllabus has many more sub-topics. Past exam papers cover the full syllabus breadth, but `keyTopics` covers only the most important topics. The `off_syllabus` check in `quiz-validator.ts` uses fuzzy Arabic string matching (`topicMatchesAnyKey`) which is generous but still rejects topics with no keyword overlap with any keyTopic.

**Specific example:** Physics `keyTopics` includes "Electromagnetic fields" but not "Thermodynamics." If a past paper chunk about thermodynamics is retrieved, and Gemini generates a thermodynamics question with `topic: "الديناميكا الحرارية"`, the validator rejects it as off-syllabus because no keyTopic fuzzy-matches "thermodynamics."

**Consequences:** Quiz generation failure rate increases after paper ingestion. Students see error messages instead of quizzes. Worse: the team disables the `off_syllabus` check to "fix" the failure rate, which removes the only guardrail against irrelevant questions.

**Prevention:**
- Expand `keyTopics` arrays to cover the full syllabus (not just exam highlights) BEFORE ingesting papers. Use the exam guide sections (`exam_guide_full.txt`) as the authoritative topic list.
- Add a `source_weight` concept: chunks from textbooks get higher retrieval weight than chunks from exam papers. This keeps textbook explanations as the primary context for quiz generation, with exam paper chunks as supplementary.
- If quiz generation fails with high rejection rates after paper ingestion, the correct fix is expanding `keyTopics`, NOT disabling the validator.
- Consider making the `off_syllabus` check softer for exam-paper-sourced questions: if the chunk came from a past paper, the topic is by definition on the syllabus (it was in a real exam). Add `allow_exam_paper_topics: true` to the validation config.

**Detection:** Monitor quiz generation rejection rates before and after paper ingestion. If rejection rate increases by more than 20 percentage points, topic coverage is misaligned.

**Phase:** Must be addressed in the same phase as exam paper ingestion. Expand `keyTopics` first, then ingest.

**Confidence:** HIGH -- verified from `quiz-validator.ts`: the `off_syllabus` check is active and `keyTopics` arrays contain only 5-7 items per subject. Past papers definitely cover more topics.

---

### Pitfall 7: Exam Paper OCR Quality Varies Wildly Between Sources

**What goes wrong:** Past papers from hussamabdin.com/edsudan/ are scanned at varying quality levels. Some are clear typed documents, others are handwritten answer keys, and some are photographed at angles. The Colab ingestion pipeline (mentioned in PROJECT.md) processes these through Gemini PDF vision or OCR, but low-quality scans produce garbled Arabic text with broken diacritics, merged characters, and lost mathematical notation. When these corrupted chunks are embedded and stored, they pollute the vector space and return as irrelevant results.

**Why it happens:** The existing pipeline already handles this for textbooks (using Gemini PDF vision extractions stored as `.txt` files). But exam papers have additional challenges:
- Handwritten Arabic in model answers is extremely difficult for OCR
- Mathematical notation in scanned papers loses structure (fractions become flat text, subscripts merge with base text)
- Some papers have stamps, watermarks, or exam board headers that get extracted as content
- The chunker expects `[page N]` markers from the extraction pipeline -- if the Colab pipeline uses a different format, chunk metadata is lost

**Consequences:** Students search for a topic and get back garbled text. AI solutions generated from corrupted text are nonsensical. The RAG pipeline's quality (the core value proposition) degrades for all users, not just those using past papers.

**Prevention:**
- Quality-gate the ingestion pipeline: after extraction, check each paper's text quality before embedding. Metrics: character count (too short = extraction failed), Arabic character ratio (too low = garbled), and presence of mathematical notation markers.
- For the Colab pipeline: ensure output format matches what `ingest.ts` expects. The chunker in `chunker.ts` expects `--- Page N ---` markers (line 239 of ingest.ts). If Colab outputs a different format, chunks will lose page metadata.
- Prioritize Gemini PDF vision over OCR for scanned papers. The existing pipeline already uses this for textbooks -- apply the same approach to papers.
- For papers with handwritten solutions: do NOT ingest the handwritten portions. Only ingest the printed question text. Generate AI solutions separately.
- Set a minimum quality threshold: if extracted text has more than 20% non-Arabic/non-mathematical characters (control characters, garbled Unicode), reject the extraction and flag for manual review.

**Detection:** After ingesting a paper, query the RAG for a known topic from that paper. If the returned chunks are garbled or contextually wrong, the extraction quality is too low.

**Phase:** Build quality gates into the ingestion pipeline before processing the full paper corpus. Process 2-3 papers first as a pilot.

**Confidence:** MEDIUM -- the existing Gemini PDF vision pipeline works well for textbooks (as documented in `ingest.ts`), but exam papers have different characteristics (shorter, more varied formatting). Actual quality depends on the specific papers from hussamabdin.com.

---

### Pitfall 8: Exam Paper Download Proxying Exceeds Vercel Function Limits

**What goes wrong:** If implementing a download proxy (recommended in Pitfall 1 prevention), the Vercel serverless function that fetches the PDF from Google Drive and streams it to the student may timeout or exceed memory limits. Vercel Hobby plan has a 10-second function timeout and 1024MB memory limit. Fetching a large PDF from Google Drive over a slow connection (common in Sudan) can easily exceed 10 seconds.

**Why it happens:** The proxy function must: (1) fetch the PDF from Google Drive, (2) handle the virus scan confirmation redirect for files >40MB, (3) buffer or stream the response to the student. If the Drive-to-Vercel fetch is slow, the function times out. If the PDF is large, buffering it exceeds memory limits.

**Consequences:** Students click "Download" and see a timeout error. The function invocation still counts against Vercel's free tier limits (100GB-hours/month).

**Prevention:**
- Avoid proxying entirely by hosting PDFs in Supabase Storage (preferred approach from Pitfall 1). Supabase serves files directly via CDN with no function invocation.
- If proxying is necessary, use streaming (pipe the Google Drive response directly to the client response without buffering). Next.js API routes support streaming responses.
- Set `export const maxDuration = 30;` on the proxy route (Vercel Pro allows up to 300 seconds, Hobby allows 10 seconds on the default but 60 seconds with `maxDuration` config).
- Add a client-side fallback: if the proxy times out, show the direct Google Drive link as a fallback with instructions for handling the virus scan page.
- Cache downloaded PDFs in Supabase Storage after the first proxy request. Subsequent downloads serve from Supabase. This is a lazy-migration pattern: PDFs migrate from Drive to Supabase on first access.

**Detection:** Test the download proxy from a slow network connection (throttle to 3G in browser DevTools). If the download fails with a 504 timeout, the proxy approach is not viable without streaming.

**Phase:** Relevant only if the proxy approach is chosen. Should be tested early to determine if Supabase Storage is the mandatory path.

**Confidence:** MEDIUM -- Vercel limits are well-documented. Whether proxying actually times out depends on Google Drive's response time, which varies. Sudan's internet speeds make timeouts more likely.

---

### Pitfall 9: Copyright Risk from Redistributing Past Exam Papers

**What goes wrong:** Sudanese Certificate exam papers are copyrighted by the National Examination Council (MONE). Hosting them directly in Supabase Storage or making them downloadable through the app could constitute unauthorized redistribution, exposing the project to takedown requests or legal action.

**Why it happens:** Past exam papers are typically copyrighted by the examining body. While many Sudanese education sites (including hussamabdin.com/edsudan/) freely distribute these papers, this does not establish a legal right to redistribute. The project is currently linking to Google Drive files (indirect hosting), but moving to Supabase Storage (direct hosting) changes the legal posture significantly.

**Consequences:** A takedown notice forces removal of all papers, breaking the core feature. If papers are already ingested into RAG, their content still exists in chunk embeddings even after removing the downloadable PDFs.

**Prevention:**
- Maintain a clear attribution to the original source (hussamabdin.com/edsudan/) on every paper.
- Prefer linking over hosting: instead of storing PDFs in Supabase, link to the existing Google Drive files or the original source. This puts the redistribution liability on the original uploader.
- If hosting directly, add a disclaimer: "These papers are shared for educational purposes. If you are the copyright holder and wish them removed, contact [email]."
- The RAG chunks from past papers are transformative use (extracted and processed for AI-assisted study), which is a stronger fair-use argument than direct PDF redistribution.
- Keep the paper-hosting architecture flexible (the `storage_provider` column from Pitfall 1) so papers can be quickly switched from direct hosting to links if a takedown is received.

**Detection:** No automated detection. Monitor for any correspondence from the Sudanese Ministry of Education or National Examination Council.

**Phase:** This is a policy decision, not a code decision. Decide the hosting strategy (link vs. host) early and document the rationale.

**Confidence:** LOW -- Sudanese copyright enforcement is unclear. Many sites distribute these papers without consequence. But legal risk should be acknowledged rather than ignored.

---

## Minor Pitfalls

### Pitfall 10: AI Solution Generation Exhausts Gemini API Quota

**What goes wrong:** Generating AI solutions for all papers at once consumes excessive Gemini API quota. Each paper has 5-7 multi-part questions. A full solution requires a detailed prompt with the question text, relevant curriculum context, and step-by-step instructions. At approximately 2,000-4,000 tokens per solution, generating solutions for 36 papers (roughly 200 questions) costs 400K-800K tokens in a single batch.

**Prevention:**
- Generate solutions on-demand, not in batch. When a student requests a solution for a specific paper, generate and cache it.
- Cache solutions in a `paper_solutions` table: `paper_id`, `question_number`, `solution_text`, `generated_at`. Subsequent requests serve from cache.
- Set a daily solution-generation limit (e.g., 10 new solutions/day globally) to smooth API costs.
- For the most popular subjects (Math, Physics, Chemistry), pre-generate and manually verify solutions before launch. Defer on-demand generation for less popular subjects.

**Phase:** Relevant when implementing the AI solutions feature. Cache design should be part of the initial implementation.

---

### Pitfall 11: Papers Library UI Does Not Handle Missing Subjects Gracefully

**What goes wrong:** The `exam_papers` table has papers for only 7-12 of the 17 subjects (the seed file covers common + sciences + some arts). When a student on the arts path browses papers, most of their subjects show "No papers available." This feels like a broken feature rather than a work-in-progress.

**Prevention:**
- Show "Papers for this subject will be added soon" instead of an empty state.
- Prioritize adding papers for subjects with the most students (Arabic, Math, English are common to all paths).
- Allow filtering by year AND by subject, so students can see everything available rather than navigating to an empty subject page.
- On the subject selection page, visually indicate which subjects have papers available (e.g., a paper count badge).

**Phase:** Part of the papers library UI phase. Plan the empty-state UX from the start.

---

### Pitfall 12: Exam-Aligned Quiz Generation Requires Exam Guide Ingestion First

**What goes wrong:** The milestone goal "Align quiz generation with exam guide topics and past paper patterns" implicitly requires that the exam guide content is already ingested and accessible via RAG. If the exam guide is not yet ingested (or its chunks have low quality), quiz alignment is impossible -- the AI has no knowledge of exam patterns beyond what is in `SUBJECT_CURRICULUM_MAP`.

**Prevention:**
- Verify exam guide ingestion status: check if `documents` table contains `file_type = 'exam_guide'` rows for all 17 subjects. The `ingest.ts` script already supports `--guide-only` mode.
- If the exam guide is already ingested (the pipeline supports it), verify chunk quality by querying a known topic and checking retrieval relevance.
- The `SUBJECT_CURRICULUM_MAP` already contains exam format descriptions derived from the exam guide. For initial alignment, use these descriptions in quiz generation prompts (already happening). Full alignment requires the actual exam guide text in RAG.

**Phase:** Exam guide ingestion should be verified/completed before quiz alignment work begins.

---

### Pitfall 13: Mixed RTL/LTR Rendering Breaks in French Quiz Questions

**What goes wrong:** French quiz questions containing Arabic instructions with embedded French text render incorrectly in the RTL layout. French words within Arabic paragraphs jump to the wrong position, parentheses and punctuation flip direction, and numbers associated with French text appear on the wrong side.

**Prevention:**
- Wrap French text segments in `<span dir="ltr">...</span>` or use the CSS `unicode-bidi: isolate` property on French text elements.
- In the `QuestionRenderer.tsx` component, detect French subject questions and apply appropriate `dir` attributes to mixed-language segments.
- Use CSS `direction: rtl` on the container but `unicode-bidi: embed; direction: ltr;` on French text spans.
- Test with actual French exam content: a grammar question with Arabic instructions and French verb conjugation examples. If the conjugation table is misaligned, the RTL/LTR isolation is broken.
- The `lang` attribute matters: set `lang="fr"` on French text spans so browser text selection and spell-check work correctly.

**Phase:** Must be addressed in the same phase as the French bilingual prompt fix (Pitfall 4). The UI rendering is as important as the AI output format.

---

## Phase-Specific Warnings

| Phase Topic | Likely Pitfall | Mitigation |
|---|---|---|
| Past papers storage design | Google Drive links break silently (Pitfall 1); Supabase storage exhaustion (Pitfall 5); copyright risk (Pitfall 9) | Host in Supabase Storage with `storage_provider` abstraction; calculate storage budget first; add attribution and takedown contact |
| AI solution generation | Wrong answers students trust (Pitfall 2); API quota exhaustion (Pitfall 10) | Mandatory AI-generated disclaimer; `solution_source` column; on-demand generation with caching; manual verification for Math/Physics/Chemistry |
| Exam paper ingestion into RAG | RAG quality contamination (Pitfall 3); OCR quality variance (Pitfall 7); quiz topic drift (Pitfall 6) | Separate document types with filtering; quality-gate extraction; expand `keyTopics` before ingestion |
| French bilingual format | Prompts produce wrong language mix (Pitfall 4); RTL/LTR rendering breaks (Pitfall 13) | Dedicated French prompt template with few-shot examples; CSS `unicode-bidi: isolate` on French text spans |
| Quiz exam alignment | Topic drift from new content (Pitfall 6); requires exam guide ingestion first (Pitfall 12) | Expand `keyTopics` from exam guide; verify exam guide ingestion status before starting |
| Papers library UI | Empty states for missing subjects (Pitfall 11); download proxy timeouts (Pitfall 8) | Design empty-state UX; prefer Supabase Storage over proxy |

---

## Sources

- [Google Drive direct download issues](https://support.google.com/sites/thread/253075501) -- uc?export=download endpoint changes
- [Google Drive issue tracker #319531488](https://issuetracker.google.com/issues/319531488) -- 403 Forbidden for direct download URLs
- [Virus scan bypass for large files](https://community.latenode.com/t/how-to-bypass-virus-scan-warning-for-large-files-in-google-drive/21799) -- Confirmation page breaks automated downloads
- [Supabase free tier limits](https://supabase.com/docs/guides/storage/uploads/file-limits) -- 1GB file storage, 500MB database, 50MB max file size
- [Supabase database size management](https://supabase.com/docs/guides/platform/database-size) -- Read-only mode when exceeding 500MB
- [AI hallucinations in education](https://www.centerforengagedlearning.org/ai-hallucinations-matter-for-more-than-academic-integrity/) -- AI makes mathematical mistakes students would not make
- [Penn State AI exam competition](https://www.psu.edu/news/campus-life/story/competition-shows-not-all-exam-questions-can-be-correctly-answered-using-ai) -- Faculty create questions AI cannot answer correctly
- [Gemini LaTeX formatting issues](https://support.google.com/gemini/thread/348090436) -- Inconsistent math notation rendering
- [RTL/LTR mixing challenges](https://www.argosmultilingual.com/blog/planning-for-rtl-languages-how-layout-content-and-qa-fit-together) -- Numerals, punctuation, and mixed-direction text layout
- [Arabic application development challenges](https://www.monterail.com/blog/challenges-solutions-developing-english-arabic-applications) -- Bidirectional text and layout issues
- [RAG chunking strategies](https://weaviate.io/blog/chunking-strategies-for-rag) -- Document-type-aware chunking for structured documents
- [Vercel function limits](https://vercel.com/docs/functions/limitations) -- Timeout, memory, and body size constraints
- [Copyright of exam papers](https://www.justanswer.com/uk-law/l9am7-simple-question-copyright-past-exam.html) -- Past papers are copyrighted; redistribution requires permission
- Codebase inspection: `supabase/seed-exam-papers.sql`, `scripts/ingest.ts`, `src/lib/rag/retriever.ts`, `src/lib/rag/prompts.ts`, `src/lib/quiz-validator.ts`, `src/lib/quiz-types.ts`, `src/lib/rag/chain.ts`
