/**
 * RAG vs Direct-PDF Evaluation Script
 *
 * Compares two approaches for answering Sudanese Year 12 student questions:
 * 1. RAG path: retrieve chunks from pgvector, build context, query Gemini
 * 2. Direct-PDF path: send the full textbook PDF to Gemini with the question
 *
 * Uses Gemini-as-judge to score both answers on 5 dimensions.
 *
 * Usage:
 *   npx tsx scripts/evaluate-rag.ts              # Full evaluation (both paths)
 *   npx tsx scripts/evaluate-rag.ts --dry-run     # Validate setup, no API calls
 *   npx tsx scripts/evaluate-rag.ts --rag-only    # Run only the RAG path
 *   npx tsx scripts/evaluate-rag.ts --direct-only # Run only the direct-PDF path
 *   npx tsx scripts/evaluate-rag.ts --help        # Show usage
 */

import dotenv from "dotenv";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

// ---------------------------------------------------------------------------
// Load environment
// ---------------------------------------------------------------------------

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

dotenv.config({ path: path.join(ROOT, ".env.local") });

// ---------------------------------------------------------------------------
// Imports (after env is loaded)
// ---------------------------------------------------------------------------

import { ragChat, type RagResponse } from "@/lib/rag/chain";
import { buildChatPrompt, SUBJECT_CURRICULUM_MAP } from "@/lib/rag/prompts";
import { GeminiPdfExtractor } from "@/lib/ai/pdf-extract";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";

/** Rate-limit delay between consecutive API calls (ms). */
const RATE_LIMIT_DELAY = 3000;

/** Maximum retries for Gemini API calls. */
const MAX_RETRIES = 3;

/** Backoff delays in seconds. */
const RETRY_BACKOFF = [5, 15, 30];

const TEXTBOOKS_DIR = path.join(ROOT, "data", "textbooks");
const QUESTIONS_PATH = path.join(ROOT, "data", "evaluation", "test-questions.json");
const RESULTS_PATH = path.join(ROOT, "data", "evaluation", "results.json");

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface TestQuestion {
  id: string;
  question: string;
  subject: string;
  pdfFile: string;
  type: string;
  expectedTopics: string[];
}

interface JudgeScores {
  accuracy: number;
  completeness: number;
  citationQuality: number;
  pedagogicalQuality: number;
  arabicQuality: number;
  total: number;
  reasoning: string;
}

interface QuestionResult {
  questionId: string;
  question: string;
  subject: string;
  questionType: string;
  ragAnswer?: string;
  ragSources?: RagResponse["sources"];
  ragLatencyMs?: number;
  ragError?: string;
  directAnswer?: string;
  directLatencyMs?: number;
  directError?: string;
  ragScores?: JudgeScores;
  directScores?: JudgeScores;
  judgePreference?: "rag" | "direct" | "tie";
}

interface EvaluationResults {
  timestamp: string;
  mode: string;
  totalQuestions: number;
  completedQuestions: number;
  results: QuestionResult[];
  summary?: {
    ragAvgScores: Record<string, number>;
    directAvgScores: Record<string, number>;
    ragWins: number;
    directWins: number;
    ties: number;
    ragAvgLatencyMs: number;
    directAvgLatencyMs: number;
  };
}

// ---------------------------------------------------------------------------
// CLI parsing
// ---------------------------------------------------------------------------

interface CliOptions {
  help: boolean;
  dryRun: boolean;
  ragOnly: boolean;
  directOnly: boolean;
  questionIds: string[] | null;
}

function parseArgs(): CliOptions {
  const args = process.argv.slice(2);
  let questionIds: string[] | null = null;
  const qIdx = args.indexOf("--questions");
  if (qIdx !== -1 && args[qIdx + 1]) {
    questionIds = args[qIdx + 1].split(",").map(s => s.trim());
  }
  return {
    help: args.includes("--help") || args.includes("-h"),
    dryRun: args.includes("--dry-run"),
    ragOnly: args.includes("--rag-only"),
    directOnly: args.includes("--direct-only"),
    questionIds,
  };
}

function printHelp(): void {
  console.log(`
RAG vs Direct-PDF Evaluation Script
====================================

Compares RAG retrieval-augmented answers with direct Gemini PDF queries
using a curated test set of Sudanese Year 12 student questions.

Usage:
  npx tsx scripts/evaluate-rag.ts [options]

Options:
  --help, -h      Show this help message
  --dry-run       Validate setup (env vars, files, questions) without API calls
  --rag-only      Run only the RAG path (skip direct-PDF queries)
  --direct-only   Run only the direct-PDF path (skip RAG queries)

Environment Variables Required:
  GEMINI_API_KEY                 Google Gemini API key
  NEXT_PUBLIC_SUPABASE_URL       Supabase project URL (for RAG path)
  NEXT_PUBLIC_SUPABASE_ANON_KEY  Supabase anon key (for RAG path)

Output:
  data/evaluation/results.json   Full evaluation results with scores
`);
}

// ---------------------------------------------------------------------------
// Gemini REST helper (replicates GeminiProvider pattern)
// ---------------------------------------------------------------------------

function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    throw new Error(
      "evaluate-rag: GEMINI_API_KEY is not set. " +
        "Get one from https://aistudio.google.com/apikey"
    );
  }
  return key;
}

function getModel(): string {
  return process.env.GEMINI_MODEL || "gemini-2.5-flash";
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Gemini REST API call with retry logic for 429/503.
 * Replicates the pattern from GeminiProvider.geminiRequest and
 * GeminiPdfExtractor.geminiRequestWithRetry.
 */
async function geminiRequest(
  apiPath: string,
  body: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const apiKey = getApiKey();
  const url = `${GEMINI_BASE}/${apiPath}${apiPath.includes("?") ? "&" : "?"}key=${apiKey}`;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      if (attempt < MAX_RETRIES) {
        const waitSec = RETRY_BACKOFF[attempt];
        console.warn(
          `  ⚠ Network error — ${message}. Retrying in ${waitSec}s (attempt ${attempt + 2}/${MAX_RETRIES + 1})`
        );
        await sleep(waitSec * 1000);
        continue;
      }
      throw new Error(`evaluate-rag: Network error after ${MAX_RETRIES + 1} attempts — ${message}`);
    }

    if (res.ok) {
      return (await res.json()) as Record<string, unknown>;
    }

    if ((res.status === 429 || res.status === 503) && attempt < MAX_RETRIES) {
      const waitSec = RETRY_BACKOFF[attempt];
      console.warn(
        `  ⚠ ${res.status} — retrying in ${waitSec}s (attempt ${attempt + 2}/${MAX_RETRIES + 1})`
      );
      await sleep(waitSec * 1000);
      continue;
    }

    let errorBody = "";
    try { errorBody = await res.text(); } catch { /* ignore */ }
    throw new Error(
      `evaluate-rag: Gemini request failed: ${res.status} ${res.statusText}` +
        (errorBody ? ` — ${errorBody.slice(0, 300)}` : "")
    );
  }

  throw new Error("evaluate-rag: Exhausted all retries");
}

// ---------------------------------------------------------------------------
// Direct-PDF query path
// ---------------------------------------------------------------------------

/** Cache of uploaded PDF file URIs to avoid re-uploading per question. */
const fileUriCache = new Map<string, string>();

/** Threshold for inline vs File API upload — matches pdf-extract.ts */
const MAX_INLINE_SIZE = 20 * 1024 * 1024;

/**
 * Query Gemini directly with a textbook PDF attached.
 *
 * For files ≤ 20MB, sends inline base64. For larger files, uses
 * GeminiPdfExtractor.uploadToFileApi() and caches the URI.
 *
 * System prompt reuses buildChatPrompt() with a context string noting
 * the full textbook is attached as PDF.
 */
async function directPdfQuery(
  question: string,
  pdfFile: string,
  subjectSlug: string
): Promise<string> {
  const pdfPath = path.join(TEXTBOOKS_DIR, pdfFile);
  const resolvedPath = path.resolve(pdfPath);
  const stat = fs.statSync(resolvedPath);
  const model = getModel();

  // Build system prompt using buildChatPrompt with a note about PDF attachment
  const contextNote = "الكتاب المدرسي الكامل مرفق كملف PDF. استخدم محتوى الكتاب المرفق للإجابة على سؤال الطالب. اذكر أرقام الصفحات والفصول التي تجد فيها المعلومات.";
  const systemPrompt = buildChatPrompt([contextNote], subjectSlug);

  // Build the PDF part (inline or File API)
  let pdfPart: Record<string, unknown>;

  if (stat.size <= MAX_INLINE_SIZE) {
    const buffer = fs.readFileSync(resolvedPath);
    pdfPart = {
      inlineData: {
        mimeType: "application/pdf",
        data: buffer.toString("base64"),
      },
    };
  } else {
    let fileUri = fileUriCache.get(resolvedPath);
    if (!fileUri) {
      console.log(`  📤 Uploading ${pdfFile} via File API (${(stat.size / 1024 / 1024).toFixed(1)} MB)...`);
      const extractor = new GeminiPdfExtractor();
      fileUri = await extractor.uploadToFileApi(resolvedPath);
      fileUriCache.set(resolvedPath, fileUri);
      console.log(`  ✓ Upload complete`);
    }
    pdfPart = {
      fileData: {
        mimeType: "application/pdf",
        fileUri,
      },
    };
  }

  const body = {
    contents: [
      {
        parts: [
          pdfPart,
          { text: `## سؤال الطالب:\n${question}` },
        ],
      },
    ],
    systemInstruction: { parts: [{ text: systemPrompt }] },
    generationConfig: {
      maxOutputTokens: 8192,
    },
  };

  const data = await geminiRequest(`models/${model}:generateContent`, body);

  // Extract text from response (same structure as GeminiProvider)
  type GeminiResponse = {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const typed = data as GeminiResponse;
  return typed.candidates?.[0]?.content?.parts?.[0]?.text || "";
}

// ---------------------------------------------------------------------------
// RAG query path (uses existing ragChat)
// ---------------------------------------------------------------------------

async function ragQuery(
  question: string,
  subjectSlug: string
): Promise<RagResponse> {
  return ragChat(question, subjectSlug);
}

// ---------------------------------------------------------------------------
// Gemini-as-judge scoring
// ---------------------------------------------------------------------------

const JUDGE_SYSTEM_PROMPT = `أنت حكم محايد ومؤهل تقيّم جودة إجابات أسئلة الشهادة السودانية.

ستُعرض عليك سؤال وإجابتان (Answer A وAnswer B) بدون معرفة مصدرهما.
قيّم كل إجابة على المحاور التالية بدرجة من 1 إلى 5:

1. **accuracy** (الدقة): مدى صحة المعلومات العلمية والمنهجية.
   - 1: أخطاء جوهرية كثيرة
   - 3: صحيحة في الأساس مع بعض الأخطاء الطفيفة
   - 5: دقيقة تماماً وموافقة للمنهج

2. **completeness** (الشمولية): مدى تغطية جميع جوانب السؤال.
   - 1: إجابة ناقصة جداً
   - 3: تغطي النقاط الأساسية
   - 5: شاملة ومفصلة

3. **citationQuality** (جودة الاستشهاد): مدى الإشارة لمصادر المنهج (صفحات، فصول، أبواب).
   - 1: لا استشهادات
   - 3: بعض الإشارات للمصادر
   - 5: استشهادات دقيقة مع أرقام صفحات وفصول

4. **pedagogicalQuality** (الجودة التعليمية): مدى ملاءمة الأسلوب لطلاب الشهادة السودانية.
   - 1: غير مناسب للمستوى
   - 3: مناسب مع بعض التحسينات الممكنة
   - 5: ممتاز — واضح، مرتب، يربط بالامتحانات

5. **arabicQuality** (جودة اللغة العربية): سلامة اللغة وجودة الصياغة.
   - 1: أخطاء لغوية كثيرة
   - 3: لغة مقبولة
   - 5: لغة سليمة وفصيحة

أرجع النتيجة كـ JSON فقط بالشكل التالي (بدون أي نص إضافي):
{
  "answerA": {
    "accuracy": N,
    "completeness": N,
    "citationQuality": N,
    "pedagogicalQuality": N,
    "arabicQuality": N,
    "reasoning": "تعليق مختصر على إجابة A"
  },
  "answerB": {
    "accuracy": N,
    "completeness": N,
    "citationQuality": N,
    "pedagogicalQuality": N,
    "arabicQuality": N,
    "reasoning": "تعليق مختصر على إجابة B"
  }
}`;

interface JudgeResponse {
  answerA: {
    accuracy: number;
    completeness: number;
    citationQuality: number;
    pedagogicalQuality: number;
    arabicQuality: number;
    reasoning: string;
  };
  answerB: {
    accuracy: number;
    completeness: number;
    citationQuality: number;
    pedagogicalQuality: number;
    arabicQuality: number;
    reasoning: string;
  };
}

function parseJudgeScores(raw: {
  accuracy: number;
  completeness: number;
  citationQuality: number;
  pedagogicalQuality: number;
  arabicQuality: number;
  reasoning: string;
}): JudgeScores {
  const total =
    raw.accuracy + raw.completeness + raw.citationQuality +
    raw.pedagogicalQuality + raw.arabicQuality;
  return { ...raw, total };
}

/**
 * Use Gemini as an impartial judge to score two answers.
 *
 * Randomizes which answer is A vs B to reduce position bias.
 * Returns scores for the RAG answer and the direct answer.
 */
async function judgeAnswers(
  question: string,
  ragAnswer: string,
  directAnswer: string
): Promise<{ ragScores: JudgeScores; directScores: JudgeScores }> {
  // Randomize order to reduce position bias
  const ragIsA = Math.random() < 0.5;
  const answerA = ragIsA ? ragAnswer : directAnswer;
  const answerB = ragIsA ? directAnswer : ragAnswer;

  const userPrompt = `## السؤال:
${question}

## Answer A:
${answerA}

## Answer B:
${answerB}

قيّم الإجابتين وأرجع JSON فقط.`;

  const model = getModel();
  const body = {
    contents: [{ role: "user", parts: [{ text: userPrompt }] }],
    systemInstruction: { parts: [{ text: JUDGE_SYSTEM_PROMPT }] },
    generationConfig: {
      maxOutputTokens: 2048,
      responseMimeType: "application/json",
    },
  };

  const data = await geminiRequest(`models/${model}:generateContent`, body);
  type GeminiResponse = {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const typed = data as GeminiResponse;
  const text = typed.candidates?.[0]?.content?.parts?.[0]?.text || "";

  // Parse JSON from response — Arabic reasoning text can contain
  // unescaped newlines and special chars that break JSON.parse.
  let parsed: JudgeResponse;

  function sanitizeJsonString(raw: string): string {
    // Replace unescaped control characters inside JSON string values.
    // Walk through the string: inside double-quoted segments, replace
    // literal newlines/tabs with escaped versions.
    return raw.replace(
      /"(?:[^"\\]|\\.)*"/g,
      (match) => match
        .replace(/(?<!\\)\n/g, "\\n")
        .replace(/(?<!\\)\r/g, "\\r")
        .replace(/(?<!\\)\t/g, "\\t")
    );
  }

  function tryParse(raw: string): JudgeResponse | null {
    try { return JSON.parse(raw); } catch { /* fall through */ }
    try { return JSON.parse(sanitizeJsonString(raw)); } catch { /* fall through */ }
    return null;
  }

  // Try direct parse first
  parsed = tryParse(text)!;
  if (!parsed) {
    // Try extracting JSON from markdown fences
    const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    const jsonStr = fenceMatch ? fenceMatch[1].trim() : text;
    const jsonMatch = jsonStr.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      parsed = tryParse(jsonMatch[0])!;
    }
    if (!parsed) {
      throw new Error(`evaluate-rag: Judge returned non-JSON response: ${text.slice(0, 200)}`);
    }
  }

  // Map back to RAG/direct based on randomization
  const ragScores = parseJudgeScores(ragIsA ? parsed.answerA : parsed.answerB);
  const directScores = parseJudgeScores(ragIsA ? parsed.answerB : parsed.answerA);

  return { ragScores, directScores };
}

// ---------------------------------------------------------------------------
// Setup validation
// ---------------------------------------------------------------------------

interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  questions: TestQuestion[];
}

function validateSetup(options: CliOptions): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Check GEMINI_API_KEY
  if (!process.env.GEMINI_API_KEY) {
    errors.push("GEMINI_API_KEY is not set");
  }

  // Check Supabase env (needed for RAG path)
  if (!options.directOnly) {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
      warnings.push("NEXT_PUBLIC_SUPABASE_URL is not set — RAG path will fail");
    }
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      warnings.push("SUPABASE_SERVICE_ROLE_KEY is not set — RAG path will fail");
    }
  }

  // Check test questions file
  if (!fs.existsSync(QUESTIONS_PATH)) {
    errors.push(`Test questions file not found: ${QUESTIONS_PATH}`);
    return { valid: false, errors, warnings, questions: [] };
  }

  let questions: TestQuestion[];
  try {
    const raw = fs.readFileSync(QUESTIONS_PATH, "utf-8");
    questions = JSON.parse(raw);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    errors.push(`Failed to parse test questions: ${message}`);
    return { valid: false, errors, warnings, questions: [] };
  }

  if (!Array.isArray(questions) || questions.length === 0) {
    errors.push("Test questions file is empty or not an array");
    return { valid: false, errors, warnings, questions: [] };
  }

  // Validate each question
  const subjects = new Set<string>();
  const types = new Set<string>();

  for (const q of questions) {
    if (!q.id || !q.question || !q.subject || !q.pdfFile) {
      errors.push(`Question ${q.id || "?"} missing required fields`);
      continue;
    }

    subjects.add(q.subject);
    types.add(q.type);

    // Check PDF exists
    if (!options.ragOnly) {
      const pdfPath = path.join(TEXTBOOKS_DIR, q.pdfFile);
      if (!fs.existsSync(pdfPath)) {
        errors.push(`PDF not found for ${q.id}: ${q.pdfFile}`);
      }
    }

    // Check subject is in curriculum map
    if (!SUBJECT_CURRICULUM_MAP[q.subject]) {
      warnings.push(`Subject "${q.subject}" for ${q.id} not in SUBJECT_CURRICULUM_MAP`);
    }
  }

  console.log(`\n📋 Test Questions Summary:`);
  console.log(`   Total: ${questions.length}`);
  console.log(`   Subjects: ${Array.from(subjects).join(", ")}`);
  console.log(`   Types: ${Array.from(types).join(", ")}`);

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    questions,
  };
}

// ---------------------------------------------------------------------------
// Evaluation runner
// ---------------------------------------------------------------------------

async function runEvaluation(
  questions: TestQuestion[],
  options: CliOptions
): Promise<EvaluationResults> {
  const runRag = !options.directOnly;
  const runDirect = !options.ragOnly;

  const mode = runRag && runDirect ? "both" : runRag ? "rag-only" : "direct-only";
  console.log(`\n🚀 Starting evaluation (mode: ${mode})...`);
  console.log(`   ${questions.length} questions to process\n`);

  const results: QuestionResult[] = [];

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    console.log(`[${i + 1}/${questions.length}] ${q.id} (${q.subject}/${q.type}): ${q.question.slice(0, 60)}...`);

    const result: QuestionResult = {
      questionId: q.id,
      question: q.question,
      subject: q.subject,
      questionType: q.type,
    };

    // RAG path
    if (runRag) {
      const start = Date.now();
      try {
        const ragResult = await ragQuery(q.question, q.subject);
        result.ragAnswer = ragResult.answer;
        result.ragSources = ragResult.sources;
        result.ragLatencyMs = Date.now() - start;
        console.log(`  ✓ RAG: ${result.ragLatencyMs}ms, ${ragResult.sources.length} sources`);
      } catch (err: unknown) {
        result.ragLatencyMs = Date.now() - start;
        result.ragError = err instanceof Error ? err.message : String(err);
        console.log(`  ✗ RAG error: ${result.ragError.slice(0, 100)}`);
      }
      await sleep(RATE_LIMIT_DELAY);
    }

    // Direct-PDF path
    if (runDirect) {
      const start = Date.now();
      try {
        result.directAnswer = await directPdfQuery(q.question, q.pdfFile, q.subject);
        result.directLatencyMs = Date.now() - start;
        console.log(`  ✓ Direct: ${result.directLatencyMs}ms`);
      } catch (err: unknown) {
        result.directLatencyMs = Date.now() - start;
        result.directError = err instanceof Error ? err.message : String(err);
        console.log(`  ✗ Direct error: ${result.directError.slice(0, 100)}`);
      }
      await sleep(RATE_LIMIT_DELAY);
    }

    // Judge scoring (only when both answers are available)
    if (result.ragAnswer && result.directAnswer) {
      try {
        const { ragScores, directScores } = await judgeAnswers(
          q.question,
          result.ragAnswer,
          result.directAnswer
        );
        result.ragScores = ragScores;
        result.directScores = directScores;

        if (ragScores.total > directScores.total) {
          result.judgePreference = "rag";
        } else if (directScores.total > ragScores.total) {
          result.judgePreference = "direct";
        } else {
          result.judgePreference = "tie";
        }

        console.log(
          `  ⚖ Judge: RAG=${ragScores.total}/25 Direct=${directScores.total}/25 → ${result.judgePreference}`
        );
        await sleep(RATE_LIMIT_DELAY);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        console.log(`  ⚠ Judge error: ${message.slice(0, 100)}`);
      }
    }

    results.push(result);
  }

  // Compute summary
  const evalResults: EvaluationResults = {
    timestamp: new Date().toISOString(),
    mode,
    totalQuestions: questions.length,
    completedQuestions: results.length,
    results,
  };

  // Build aggregate scores if we have judge results
  const judged = results.filter((r) => r.ragScores && r.directScores);
  if (judged.length > 0) {
    const dims = ["accuracy", "completeness", "citationQuality", "pedagogicalQuality", "arabicQuality"] as const;
    const ragAvgScores: Record<string, number> = {};
    const directAvgScores: Record<string, number> = {};

    for (const dim of dims) {
      ragAvgScores[dim] = judged.reduce((sum, r) => sum + (r.ragScores![dim] || 0), 0) / judged.length;
      directAvgScores[dim] = judged.reduce((sum, r) => sum + (r.directScores![dim] || 0), 0) / judged.length;
    }

    ragAvgScores.total = judged.reduce((sum, r) => sum + r.ragScores!.total, 0) / judged.length;
    directAvgScores.total = judged.reduce((sum, r) => sum + r.directScores!.total, 0) / judged.length;

    const ragLatencies = results.filter((r) => r.ragLatencyMs != null);
    const directLatencies = results.filter((r) => r.directLatencyMs != null);

    evalResults.summary = {
      ragAvgScores,
      directAvgScores,
      ragWins: results.filter((r) => r.judgePreference === "rag").length,
      directWins: results.filter((r) => r.judgePreference === "direct").length,
      ties: results.filter((r) => r.judgePreference === "tie").length,
      ragAvgLatencyMs: ragLatencies.length > 0
        ? ragLatencies.reduce((sum, r) => sum + r.ragLatencyMs!, 0) / ragLatencies.length
        : 0,
      directAvgLatencyMs: directLatencies.length > 0
        ? directLatencies.reduce((sum, r) => sum + r.directLatencyMs!, 0) / directLatencies.length
        : 0,
    };
  }

  return evalResults;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const options = parseArgs();

  if (options.help) {
    printHelp();
    process.exit(0);
  }

  console.log("═══════════════════════════════════════════════════");
  console.log("  RAG vs Direct-PDF Evaluation");
  console.log("═══════════════════════════════════════════════════");

  // Validate setup
  console.log("\n🔍 Validating setup...");
  const validation = validateSetup(options);

  if (validation.warnings.length > 0) {
    console.log("\n⚠ Warnings:");
    for (const w of validation.warnings) {
      console.log(`  - ${w}`);
    }
  }

  if (validation.errors.length > 0) {
    console.log("\n❌ Errors:");
    for (const e of validation.errors) {
      console.log(`  - ${e}`);
    }
    process.exit(1);
  }

  console.log("\n✅ Setup validation passed");

  if (options.dryRun) {
    console.log("\n🏁 Dry run complete — setup is valid, no API calls made.");
    console.log(`   ${validation.questions.length} questions ready for evaluation.`);
    console.log(`   Run without --dry-run to execute the full evaluation.`);
    process.exit(0);
  }

  // Run evaluation
  let questions = validation.questions;
  if (options.questionIds) {
    questions = questions.filter(q => options.questionIds!.includes(q.id));
    if (questions.length === 0) {
      console.log(`\n❌ No questions match IDs: ${options.questionIds.join(", ")}`);
      process.exit(1);
    }
    console.log(`\n🔎 Filtered to ${questions.length} questions: ${options.questionIds.join(", ")}`);
  }
  const evalResults = await runEvaluation(questions, options);

  // Write results
  const resultsDir = path.dirname(RESULTS_PATH);
  if (!fs.existsSync(resultsDir)) {
    fs.mkdirSync(resultsDir, { recursive: true });
  }
  fs.writeFileSync(RESULTS_PATH, JSON.stringify(evalResults, null, 2), "utf-8");
  console.log(`\n📊 Results written to ${RESULTS_PATH}`);

  // Print summary
  if (evalResults.summary) {
    const s = evalResults.summary;
    console.log("\n═══════════════════════════════════════════════════");
    console.log("  SUMMARY");
    console.log("═══════════════════════════════════════════════════");
    console.log(`  RAG wins: ${s.ragWins}  |  Direct wins: ${s.directWins}  |  Ties: ${s.ties}`);
    console.log(`  RAG avg total: ${s.ragAvgScores.total?.toFixed(1)}/25`);
    console.log(`  Direct avg total: ${s.directAvgScores.total?.toFixed(1)}/25`);
    console.log(`  RAG avg latency: ${s.ragAvgLatencyMs.toFixed(0)}ms`);
    console.log(`  Direct avg latency: ${s.directAvgLatencyMs.toFixed(0)}ms`);
    console.log("═══════════════════════════════════════════════════\n");
  }
}

main().catch((err) => {
  console.error("\n💥 Fatal error:", err);
  process.exit(1);
});
