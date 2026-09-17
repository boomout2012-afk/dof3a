// ---------------------------------------------------------------------------
// Integration Test Helpers
// ---------------------------------------------------------------------------
// Shared utilities for the subject quality integration test suite.
// ---------------------------------------------------------------------------

import { SUBJECTS } from "@/lib/constants";
import type { GeneratedQuestion } from "@/lib/quiz-types";

// ---------------------------------------------------------------------------
// Subject Slugs (derived from constants — single source of truth)
// ---------------------------------------------------------------------------

/** All 17 subject slugs from the SUBJECTS constant. */
export const SUBJECT_SLUGS = SUBJECTS.map((s) => s.id);

// ---------------------------------------------------------------------------
// Curriculum Queries — one representative question per subject
// ---------------------------------------------------------------------------

/**
 * Map of subject slug → a sample curriculum question suitable for RAG retrieval.
 * These are real exam-style questions a student might ask.
 */
export const CURRICULUM_QUERIES: Record<string, string> = {
  // Common
  arabic: "ما هي أنواع اسم الفاعل وكيف يُصاغ من الثلاثي وغير الثلاثي؟",
  english:
    "Explain the difference between the present perfect and past simple tenses with examples.",
  islamic: "ما هي أركان الصلاة وما الفرق بين الركن والواجب والسنة؟",

  // Sciences — mandatory
  math: "أوجد تكامل الدالة $f(x) = 3x^2 + 2x - 5$ وتحقق من الإجابة بالتفاضل.",
  physics: "اشرح قانون كولوم واحسب القوة بين شحنتين كهربائيتين.",
  chemistry: "وضح آلية تفاعل الاستبدال النيوكليوفيلي في الهاليدات العضوية.",

  // Sciences — electives
  biology:
    "قارن بين الانقسام المتساوي والانقسام الاختزالي من حيث المراحل والنتائج.",
  computer_science: "اشرح خوارزمية البحث الثنائي وحلل تعقيدها الزمني.",
  engineering: "احسب القوة المحصلة لمجموعة قوى متلاقية في نقطة واحدة.",

  // Arts — mandatory
  math_basic:
    "أوجد مشتقة الدالة $f(x) = x^3 - 4x + 7$ واحسب قيمتها عند $x = 2$.",
  geography: "ما هي العوامل المؤثرة في توزيع السكان في السودان؟",
  history: "تحدث عن أسباب ونتائج ثورة 1924 في السودان.",

  // Arts — electives
  islamic_studies: "ما هي مقاصد الشريعة الإسلامية الخمسة وكيف تُرتَّب؟",
  english_literature:
    "Discuss the theme of cultural conflict in Things Fall Apart by Chinua Achebe.",
  french: "Conjuguez le verbe 'être' au présent et au passé composé.",
  family_science: "ما هي العناصر الغذائية الأساسية وما وظيفة كل منها في الجسم؟",
  arts_design: "ما هي عناصر التصميم الأساسية وكيف تُستخدم في التكوين الفني؟",
};

// ---------------------------------------------------------------------------
// Gendered Patterns — strings that should NOT appear in AI output
// ---------------------------------------------------------------------------

/**
 * Arabic gendered address patterns that violate the project's gender-neutral policy.
 * Tests assert that AI output does NOT contain any of these.
 */
export const GENDERED_PATTERNS: string[] = [
  "يا بني",
  "يا ابني",
  "يا ابنتي",
  "يا بنتي",
  "ابني",
  "ابنتي",
];

// ---------------------------------------------------------------------------
// Delay
// ---------------------------------------------------------------------------

/** Simple async sleep. */
export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// Retry with Exponential Backoff
// ---------------------------------------------------------------------------

/**
 * Retry an async function with exponential backoff.
 * Retries on any thrown error — the caller should throw on transient failures
 * (rate limits, 5xx) and NOT throw on permanent failures (bad prompt, etc.).
 */
export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  maxRetries: number = 3,
  baseDelay: number = 2000,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      // Provider quotas need operator action or a later run, not repeated billable calls.
      if (err instanceof Error && /\b429\b|quota exceeded/i.test(err.message))
        throw err;
      if (attempt < maxRetries) {
        const backoff = baseDelay * Math.pow(2, attempt);
        const jitter = Math.random() * 1000;
        await delay(backoff + jitter);
      }
    }
  }
  throw lastError;
}

// ---------------------------------------------------------------------------
// Quiz JSON Parser
// ---------------------------------------------------------------------------

/**
 * Parse a quiz JSON array from Gemini's response text.
 * Handles:
 * - Markdown code fences (```json ... ```)
 * - Invalid JSON escape sequences from LaTeX (\sin, \alpha, \pi → \\sin, \\alpha, \\pi)
 * - Literal newlines inside JSON string values (K011)
 * - Object-wrapped arrays ({ "questions": [...] })
 */
export function parseQuizJSON(text: string): GeneratedQuestion[] {
  // Strip markdown code fences if present
  let cleaned = text.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*\n?([\s\S]*?)```/);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  // Fix invalid JSON escape sequences from LaTeX (e.g., \sin → \\sin, \alpha → \\alpha)
  // Valid JSON escapes after \: " \ / b f n r t u — everything else is invalid.
  // We double-escape any \ NOT followed by a valid JSON escape character.
  cleaned = cleaned.replace(/\\(?!["\\/bfnrtu])/g, "\\\\");

  // Sanitize literal newlines inside JSON string values (K011)
  cleaned = cleaned.replace(/\n/g, (match, offset: number) => {
    const before = cleaned.slice(0, offset);
    let inString = false;
    for (let i = 0; i < before.length; i++) {
      if (before[i] === '"' && (i === 0 || before[i - 1] !== "\\")) {
        inString = !inString;
      }
    }
    return inString ? " " : match;
  });

  const parsed = JSON.parse(cleaned);

  // Handle object-wrapped arrays (Gemini sometimes returns { "questions": [...] })
  if (!Array.isArray(parsed) && typeof parsed === "object" && parsed !== null) {
    const keys = Object.keys(parsed);
    const arrayKey = keys.find((k) => Array.isArray(parsed[k]));
    if (arrayKey) {
      return parsed[arrayKey] as GeneratedQuestion[];
    }
    throw new Error(
      "Expected JSON array of questions, got object without array field",
    );
  }

  if (!Array.isArray(parsed)) {
    throw new Error("Expected JSON array of questions");
  }

  return parsed as GeneratedQuestion[];
}
