# Technology Stack: v1.1 Exam Alignment & Past Papers

**Project:** Dof3a (v1.1 milestone)
**Researched:** 2026-04-11
**Scope:** PDF document library, AI-generated exam solutions, bilingual French prompt engineering

## Executive Summary

This milestone requires no new npm dependencies. The existing stack (Supabase Storage for PDF hosting, Gemini REST API for solution generation, and the prompt system in `prompts.ts`/`prompts-i18n.ts`) covers all v1.1 requirements. The work is integration and prompt engineering, not library adoption.

---

## Recommended Stack Additions

### PDF Storage & Serving: Supabase Storage (public bucket)

| Aspect | Decision | Rationale |
|--------|----------|-----------|
| **Storage backend** | Supabase Storage public bucket `exam-papers` | Already on Supabase free tier (1 GB file storage, 50 MB/file limit). PDFs served via global CDN. No new service needed. |
| **Access model** | Public bucket | Exam papers are accessible to all authenticated users (per existing RLS policy). Public bucket gives high CDN cache-hit ratio and simple URL structure. |
| **URL format** | `https://{project}.supabase.co/storage/v1/object/public/exam-papers/{subject}/{year}/{filename}.pdf` | Predictable, bookmarkable. Organized by subject slug and year. |
| **Download behavior** | Append `?download` query param for forced download | Supabase Storage natively supports `?download=customname.pdf` for Content-Disposition header. |
| **Migration from Google Drive** | Replace `docs.google.com/uc?export=download&id=...` URLs in `exam_papers.file_url` | Current seed data uses Google Drive direct-download URLs which are unreliable (rate-limited, require consent click for large files). Supabase Storage URLs are stable and CDN-backed. |

**Confidence:** HIGH -- Supabase Storage docs confirm public bucket serving, CDN, and download parameter support.

**Free tier limits (verified):**
- 1 GB total file storage
- 50 MB max per file (exam papers are typically 1-5 MB, well within limits)
- 10 GB bandwidth/month across org (5 GB cached + 5 GB uncached)
- 36 existing papers x ~3 MB average = ~108 MB, leaving ~890 MB headroom

**No new dependency needed.** `@supabase/supabase-js` (already at v2.47.0) includes the Storage client via `supabase.storage.from('exam-papers')`.

### AI-Generated Exam Solutions: Gemini REST API (existing)

| Aspect | Decision | Rationale |
|--------|----------|-----------|
| **Model** | `gemini-2.5-flash` (current default) | Already configured. Supports PDF document understanding natively. 258 tokens per PDF page -- a 10-page exam paper costs ~2,580 tokens. |
| **PDF input method** | Inline base64 via `inlineData` field | Exam papers are <20 MB. Pass base64-encoded PDF directly in the `generateContent` request body. No File API upload step needed. |
| **Solution storage** | Markdown in a new `exam_solutions` table | Schema already has `solution_url text` column on `exam_papers`. But storing full Markdown solutions in a dedicated table enables in-app rendering without a second file download. |
| **Generation trigger** | Admin-initiated batch job, not user-triggered | Solution generation is expensive (full paper analysis). Generate once, store permanently. Run via `scripts/generate-solutions.ts` or API route with admin auth. |

**Confidence:** HIGH -- Gemini REST API document processing docs confirm inline base64 PDF support for <20 MB files.

**REST API call structure (matches existing GeminiProvider pattern):**
```typescript
// Extend existing GeminiProvider.generateText to accept PDF
const body = {
  contents: [{
    role: "user",
    parts: [
      { inlineData: { mimeType: "application/pdf", data: base64PdfContent } },
      { text: "Generate detailed solutions for each question in this exam paper..." }
    ]
  }],
  systemInstruction: { parts: [{ text: solutionSystemPrompt }] }
};
```

**No new dependency needed.** The existing `GeminiProvider` in `src/lib/ai/gemini.ts` uses raw `fetch()` against the REST API. Add a `generateFromPdf()` method using the same pattern.

### Bilingual French Prompt Engineering: Prompt System (existing)

| Aspect | Decision | Rationale |
|--------|----------|-----------|
| **Pattern** | Arabic instructions + French content (L1 metalanguage + L2 target) | Matches how Sudanese teachers actually teach French -- explaining grammar in Arabic, providing examples in French. Already partially implemented via `instructionOverride` in `SUBJECT_CURRICULUM_MAP.french`. |
| **Prompt architecture** | Mixed-language prompts outperform monolingual by up to 49.49% | Research shows that using the student's L1 (Arabic) for instructions while keeping target language (French) content intact produces better results than all-French or all-Arabic prompts. |
| **Implementation** | Expand `prompts-i18n.ts` with French-specific prompt templates | Add `CHAT_SYSTEM_PROMPT_FR`, `QUIZ_GENERATION_PROMPT_FR`, `STUDY_GUIDE_PROMPT_FR`, `GRADING_PROMPT_FR` that follow the bilingual pattern. |
| **Language detection** | Add `"french"` to language routing in `getPromptLanguage()` | Currently returns `"ar"` or `"en"`. Add `"fr"` as return value, route `french` subject slug to the new French templates. |

**Confidence:** MEDIUM -- The bilingual prompt pattern is well-supported by research, but the specific Arabic+French prompt wording will need iteration with real Sudanese French exam papers to tune quality.

**No new dependency needed.** Pure prompt engineering changes in existing files.

---

## Schema Changes Required

### New table: `exam_solutions`

```sql
create table public.exam_solutions (
  id uuid primary key default extensions.uuid_generate_v4(),
  exam_paper_id uuid not null references public.exam_papers on delete cascade,
  content text not null,              -- Markdown-formatted solutions
  generated_by text default 'gemini', -- Model that generated it
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(exam_paper_id)               -- One solution per paper
);

alter table public.exam_solutions enable row level security;

create policy "Solutions readable by authenticated users"
  on public.exam_solutions for select
  to authenticated
  using (status = 'published');
```

**Rationale:** Storing solutions as Markdown (not PDF) enables:
- In-app rendering with existing `react-markdown` + `rehype-katex` pipeline
- Easy editing/correction before publishing
- No additional storage cost for generated content

### Modify `exam_papers` table

```sql
-- Add metadata columns for better filtering and RAG integration
alter table public.exam_papers add column paper_type text default 'exam' 
  check (paper_type in ('exam', 'model_answer', 'exam_guide'));
alter table public.exam_papers add column has_solution boolean default false;
alter table public.exam_papers add column storage_path text;  -- Supabase Storage path
```

### Modify `documents` table (for RAG ingestion of past papers)

No schema change needed. The existing `documents` + `chunks` tables support ingesting exam papers as another document type. Tag them with appropriate `subject_id` and use `chapter` field to store the year (e.g., `"2022"`) for filtering.

---

## No New Dependencies

| Requirement | Covered By | Already Installed |
|-------------|-----------|-------------------|
| PDF storage/serving | Supabase Storage via `@supabase/supabase-js` | Yes (v2.47.0) |
| PDF text extraction (for RAG ingestion) | `pdf-parse` + `tesseract.js` | Yes (v2.4.5 + v7.0.0) |
| PDF rendering in browser (optional viewer) | `pdfjs-dist` | Yes (v4.0.379) |
| AI solution generation | Gemini REST API via `GeminiProvider` | Yes (raw fetch) |
| Markdown rendering of solutions | `react-markdown` + `rehype-katex` + `remark-math` | Yes |
| Input validation | `zod` | Yes (v3.24.4) |

---

## Alternatives Considered

| Category | Recommended | Alternative | Why Not |
|----------|-------------|-------------|---------|
| PDF hosting | Supabase Storage (public bucket) | Keep Google Drive URLs | Drive URLs are unreliable -- rate-limited, consent screens, no CDN. Supabase Storage is already in the stack. |
| PDF hosting | Supabase Storage (public bucket) | Vercel Blob | Adds a new service and billing. Supabase Storage is already provisioned and free. |
| Solution format | Markdown in `exam_solutions` table | PDF generated with a library | PDFs are harder to render inline, edit, or correct. Markdown uses the existing rendering pipeline. |
| Solution generation | Inline base64 PDF to Gemini | Gemini Files API upload | Files API adds complexity (upload, poll, reference). Inline works for <20 MB files. Exam papers are 1-5 MB. |
| French prompts | Mixed Arabic+French templates | Fully French prompts | Students read French as L2. Arabic metalanguage improves comprehension. Research confirms 49% improvement with mixed-language prompts. |
| French prompts | Expand `prompts-i18n.ts` | Separate prompt service | Over-engineering. The existing file pattern (`prompts.ts` + `prompts-i18n.ts`) cleanly separates language variants. |

---

## Implementation Patterns

### Supabase Storage Integration

```typescript
// Upload a PDF to exam papers bucket (admin/script usage)
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(url, serviceRoleKey);

const storagePath = `${subjectSlug}/${year}/${filename}`;
const { data, error } = await supabase.storage
  .from('exam-papers')
  .upload(storagePath, pdfBuffer, {
    contentType: 'application/pdf',
    upsert: false,
  });

// Get public URL for database storage
const { data: { publicUrl } } = supabase.storage
  .from('exam-papers')
  .getPublicUrl(storagePath);
```

### Gemini PDF Solution Generation

```typescript
// Extend GeminiProvider -- add to src/lib/ai/gemini.ts
async generateFromPdf(
  pdfBase64: string,
  prompt: string,
  systemPrompt?: string
): Promise<string> {
  const body: Record<string, unknown> = {
    contents: [{
      role: "user",
      parts: [
        { inlineData: { mimeType: "application/pdf", data: pdfBase64 } },
        { text: prompt }
      ]
    }],
  };
  if (systemPrompt) {
    body.systemInstruction = { parts: [{ text: systemPrompt }] };
  }
  const res = await this.geminiRequest(
    `models/${this.model}:generateContent`,
    body
  );
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
}
```

### French Bilingual Prompt Pattern

The existing `instructionOverride` for French in `SUBJECT_CURRICULUM_MAP` already sets the right tone:

> "الشرح والتعليمات بالعربية، مع تضمين المصطلحات والمفردات والنصوص الفرنسية داخل الإجابة"

Expand this into full prompt templates in `prompts-i18n.ts`:

```typescript
// Key pattern: Arabic frame, French content
export const CHAT_SYSTEM_PROMPT_FR = `أنت "دفعة"، أستاذ سوداني متمرس في تدريس اللغة الفرنسية...

## أسلوب التدريس:
- التعليمات والشرح: بالعربية دائماً
- الأمثلة والتمارين والمصطلحات: بالفرنسية
- ا��قواعد: اشرحها بالعربية ثم أعطِ الأمثلة بالفرنسية
- عند ذكر مصطلح فرنسي، أضف ترجمته بالعربية بين قوسين في أول ذكر فقط

Exemple de format attendu:
- القاعدة بالعربية: "الفعل في المضارع يتصرف حسب الضمير"
- L'exemple en français: "Je parle, tu parles, il parle"

{subject_section}

## السياق من الكتاب:
{context}

${INJECTION_GUARDRAIL_AR}`;
```

### Language Routing Update

```typescript
// In prompts.ts -- update getPromptLanguage()
const ENGLISH_SUBJECT_SLUGS = new Set(["english", "english_literature"]);
const FRENCH_SUBJECT_SLUGS = new Set(["french"]);

export function getPromptLanguage(subjectSlug?: string): "ar" | "en" | "fr" {
  if (subjectSlug && ENGLISH_SUBJECT_SLUGS.has(subjectSlug)) return "en";
  if (subjectSlug && FRENCH_SUBJECT_SLUGS.has(subjectSlug)) return "fr";
  return "ar";
}
```

Then update `buildChatPrompt`, `buildQuizPrompt`, `buildStudyGuidePrompt`, and `buildGradingPrompt` to select FR templates when `lang === "fr"`.

---

## Environment Variables

No new environment variables needed. All existing vars cover v1.1:

| Variable | Purpose | Status |
|----------|---------|--------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL (includes Storage) | Existing |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client-side Supabase auth | Existing |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side RAG retrieval + Storage admin | Existing |
| `GEMINI_API_KEY` | Gemini API for solution generation | Existing |
| `GEMINI_MODEL` | Model selection (defaults to `gemini-2.5-flash`) | Existing |

---

## Cost Impact Assessment

| Operation | Cost | Notes |
|-----------|------|-------|
| Supabase Storage | $0 (free tier) | ~108 MB of PDFs fits in 1 GB limit |
| Supabase bandwidth | $0 (free tier) | 10 GB/month sufficient for student downloads |
| Gemini solution generation | ~$0.01-0.05 per paper | One-time cost per paper. 36 papers x ~3K tokens input + ~5K tokens output. Runs once, stored permanently. |
| Gemini RAG (ongoing) | No change | Same embedding + retrieval cost as current usage |

---

## Sources

- [Supabase Storage Docs](https://supabase.com/docs/guides/storage) -- bucket types, CDN, RLS
- [Supabase Storage Downloads](https://supabase.com/docs/guides/storage/serving/downloads) -- `?download` parameter, signed URLs
- [Supabase Storage File Limits](https://supabase.com/docs/guides/storage/uploads/file-limits) -- 50 MB/file free tier limit
- [Supabase Bandwidth Docs](https://supabase.com/docs/guides/storage/serving/bandwidth) -- 10 GB/month free tier
- [Gemini API Document Processing](https://ai.google.dev/gemini-api/docs/document-processing) -- PDF input, 258 tokens/page, 1000 page limit
- [Gemini File Input Methods](https://ai.google.dev/gemini-api/docs/file-input-methods) -- inline base64 vs Files API
- [Gemini 2.5 Flash PDF Analysis](https://dev.to/gde/gemini-25-flash-analyzing-pdf-papers-directly-from-public-urls-with-the-gemini-file-api-kah) -- REST API patterns
- [Multilingual Prompt Engineering Survey](https://arxiv.org/html/2505.11665v1) -- 49% improvement with mixed-language prompts
- [Multilingual Semantic Alignment](https://latitude-blog.ghost.io/blog/multilingual-prompt-engineering-for-semantic-alignment/) -- L1+L2 prompt patterns
