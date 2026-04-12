// ---------------------------------------------------------------------------
// Multi-Format Quiz Types & Subject-Format Mapping
// ---------------------------------------------------------------------------
// Consumed by quiz generation prompts, API routes, and frontend renderers.
// Format mapping derived from SUBJECT_CURRICULUM_MAP.examFormat in prompts.ts.
// ---------------------------------------------------------------------------

/**
 * The four question types that cover all 17 الشهادة السودانية subjects.
 */
export type QuestionType = "mcq" | "short_answer" | "essay" | "calculation";

/**
 * Configuration for which question formats a subject uses.
 * - `primary` — the dominant question type for the subject
 * - `secondary` — optional second type to mix in
 * - `mixRatio` — [primary, secondary] ratio when both are present (e.g. [3, 2] = 60/40)
 */
export interface SubjectFormatConfig {
  primary: QuestionType;
  secondary?: QuestionType;
  mixRatio?: [number, number];
}

/**
 * Maps each subject slug to its default question format(s).
 * Derived from SUBJECT_CURRICULUM_MAP.examFormat descriptions.
 *
 * | Subject            | Primary      | Secondary    | Rationale                                                       |
 * |--------------------|-------------|--------------|------------------------------------------------------------------|
 * | physics            | calculation | short_answer | مسائل حسابية + أسئلة نظرية قصيرة                                |
 * | chemistry          | calculation | short_answer | حسابية + نظرية (تعريف، تعليل، مقارنة)                          |
 * | math               | calculation | —            | حل مسائل فقط — لا توجد أسئلة نظرية                              |
 * | biology            | short_answer| mcq          | تعريفات ومقارنات وشرح + MCQ في السؤال الرابع فقط (15/100)      |
 * | arabic             | short_answer| essay        | نحو وصرف (إعراب) + تعبير مقالي                                  |
 * | english            | short_answer| essay        | Grammar exercises + essay writing                                |
 * | islamic            | short_answer| essay        | حفظ وشرح + فقه نظري                                             |
 * | geography          | short_answer| essay        | عللي/فسّري + أسئلة نظرية                                        |
 * | history            | short_answer| essay        | موضوعي (أكمل/صوّب) + مقالي 40/100                              |
 * | computer_science   | short_answer| calculation  | نظري (تعريفات، خوارزميات) + تطبيقي (عد ثنائي، دوائر منطقية)    |
 * | engineering        | calculation | short_answer | ميكانيكا/كهرباء حسابية + أسئلة نظرية                            |
 * | family_science     | short_answer| essay        | تغذية وصحة نظرية + مقارنات ومقالات قصيرة                        |
 * | math_basic         | calculation | —            | دوال وتفاضل وتكامل وإحصاء — حل مسائل فقط                       |
 * | islamic_studies    | short_answer| essay        | أصول فقه ومصطلح حديث + حفظ وشرح                                 |
 * | french             | short_answer| essay        | قواعد + قراءة وفهم + إنشاء                                      |
 * | english_literature | mcq         | short_answer | 30 درجة MCQ + إجابات قصيرة ومزاوجة لكل كتاب                    |
 * | arts_design        | essay       | short_answer | نظريات فنية مقالية + وصف تصميمات                                |
 */
export const SUBJECT_FORMAT_MAP: Record<string, SubjectFormatConfig> = {
  // Common
  arabic: { primary: "short_answer", secondary: "essay", mixRatio: [3, 2] },
  english: { primary: "short_answer", secondary: "essay", mixRatio: [3, 2] },
  islamic: { primary: "short_answer", secondary: "essay", mixRatio: [3, 2] },
  // Sciences — mandatory
  physics: { primary: "calculation", secondary: "short_answer", mixRatio: [3, 2] },
  chemistry: { primary: "calculation", secondary: "short_answer", mixRatio: [3, 2] },
  math: { primary: "calculation" },
  // Sciences — electives
  biology: { primary: "short_answer", secondary: "mcq", mixRatio: [3, 2] },
  computer_science: { primary: "short_answer", secondary: "calculation", mixRatio: [3, 2] },
  engineering: { primary: "calculation", secondary: "short_answer", mixRatio: [3, 2] },
  family_science: { primary: "short_answer", secondary: "essay", mixRatio: [3, 2] },
  // Arts — mandatory
  math_basic: { primary: "calculation" },
  geography: { primary: "short_answer", secondary: "essay", mixRatio: [3, 2] },
  history: { primary: "short_answer", secondary: "essay", mixRatio: [3, 2] },
  // Arts — electives
  islamic_studies: { primary: "short_answer", secondary: "essay", mixRatio: [3, 2] },
  english_literature: { primary: "mcq", secondary: "short_answer", mixRatio: [3, 2] },
  french: { primary: "short_answer", secondary: "essay", mixRatio: [3, 2] },
  // Shared elective
  arts_design: { primary: "essay", secondary: "short_answer", mixRatio: [3, 2] },
};

/**
 * Returns the ordered list of question formats for a subject.
 * Falls back to `['mcq']` for unknown subjects (safe default).
 * MCQ is always included — appended if the config doesn't already specify it.
 */
export function getFormatsForSubject(slug: string): QuestionType[] {
  const config = SUBJECT_FORMAT_MAP[slug];
  if (!config) return ["mcq"];
  const result: QuestionType[] = config.secondary
    ? [config.primary, config.secondary]
    : [config.primary];
  if (!result.includes("mcq")) {
    result.push("mcq");
  }
  return result;
}

/**
 * Splits a total question count into per-type counts with ≥30% MCQ.
 * Non-MCQ formats are split according to the subject's `mixRatio` config.
 * Returns a map from question type to count.
 */
export function calculateFormatCounts(
  slug: string,
  totalCount: number
): Record<QuestionType, number> {
  if (totalCount <= 0) return { mcq: 0 } as Record<QuestionType, number>;

  const formats = getFormatsForSubject(slug);

  // Single format (shouldn't happen after MCQ injection, but safety)
  if (formats.length === 1) {
    return { [formats[0]]: totalCount } as Record<QuestionType, number>;
  }

  const mcqCount = Math.max(1, Math.round(totalCount * 0.3));
  const remaining = totalCount - mcqCount;
  const nonMcqFormats = formats.filter((f) => f !== "mcq");

  if (nonMcqFormats.length === 0) {
    // All formats are MCQ (shouldn't happen)
    return { mcq: totalCount } as Record<QuestionType, number>;
  }

  if (nonMcqFormats.length === 1) {
    return {
      mcq: mcqCount,
      [nonMcqFormats[0]]: remaining,
    } as Record<QuestionType, number>;
  }

  // Two non-MCQ formats: split remaining using mixRatio
  const config = SUBJECT_FORMAT_MAP[slug];
  const [a, b] = config?.mixRatio || [3, 2];
  const firstCount = Math.round(remaining * a / (a + b));
  const secondCount = remaining - firstCount;

  return {
    mcq: mcqCount,
    [nonMcqFormats[0]]: firstCount,
    [nonMcqFormats[1]]: secondCount,
  } as Record<QuestionType, number>;
}

// ---------------------------------------------------------------------------
// Generated Question Interfaces (AI output shapes)
// ---------------------------------------------------------------------------

/** Base fields shared by all generated question types */
interface GeneratedQuestionBase {
  question: string;
  explanation: string;
  /** The keyTopic this question addresses (declared by LLM, validated post-generation) */
  topic?: string;
}

/** MCQ — traditional A/B/C/D with a single correct letter */
export interface GeneratedMCQ extends GeneratedQuestionBase {
  type: "mcq";
  options: Record<string, string>; // { A: "...", B: "...", C: "...", D: "..." }
  correctAnswer: string; // "A" | "B" | "C" | "D"
}

/** Short answer — brief text response (definitions, grammar, fill-in-blank) */
export interface GeneratedShortAnswer extends GeneratedQuestionBase {
  type: "short_answer";
  modelAnswer: string;
  maxScore: number;
}

/** Essay — longer written response (مقالية, analysis, comparison) */
export interface GeneratedEssay extends GeneratedQuestionBase {
  type: "essay";
  modelAnswer: string;
  gradingRubric: string;
  maxScore: number;
}

/** Calculation — step-by-step math/physics/engineering with LaTeX */
export interface GeneratedCalculation extends GeneratedQuestionBase {
  type: "calculation";
  modelAnswer: string;
  steps: string[];
  maxScore: number;
}

/** Union of all generated question shapes */
export type GeneratedQuestion =
  | GeneratedMCQ
  | GeneratedShortAnswer
  | GeneratedEssay
  | GeneratedCalculation;

// ---------------------------------------------------------------------------
// Database Row Interface
// ---------------------------------------------------------------------------

/**
 * Represents a quiz_questions row including the new multi-format columns.
 * Extends the implicit shape already used in API routes.
 */
export interface QuizQuestionRow {
  id: string;
  quiz_id: string;
  question_text: string;
  question_type: QuestionType;
  options: Record<string, string> | null; // null for non-MCQ
  correct_answer: string;
  user_answer: string | null;
  explanation: string | null;
  max_score: number;
  grading_feedback: string | null;
  order_num: number;
}
