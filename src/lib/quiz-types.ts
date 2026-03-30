// ---------------------------------------------------------------------------
// Multi-Format Quiz Types & Subject-Format Mapping
// ---------------------------------------------------------------------------
// Consumed by quiz generation prompts, API routes, and frontend renderers.
// Format mapping derived from SUBJECT_CURRICULUM_MAP.examFormat in prompts.ts.
// ---------------------------------------------------------------------------

/**
 * The four question types that cover all 11 الشهادة السودانية subjects.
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
 * | Subject    | Primary      | Secondary    | Rationale                                    |
 * |------------|-------------|--------------|----------------------------------------------|
 * | physics    | calculation | short_answer | مسائل حسابية + أسئلة نظرية قصيرة             |
 * | chemistry  | calculation | mcq          | حسابية + نظرية (MCQ for theory portion)      |
 * | math       | calculation | —            | حل مسائل فقط — لا توجد أسئلة نظرية           |
 * | biology    | mcq         | short_answer | أسئلة نظرية + تعريفات ومقارنات               |
 * | arabic     | short_answer| essay        | نحو وصرف (إعراب) + تعبير مقالي               |
 * | english    | short_answer| essay        | Grammar exercises + essay writing             |
 * | islamic    | short_answer| essay        | حفظ وشرح + فقه نظري                          |
 * | geography  | short_answer| essay        | عللي/فسّري + أسئلة نظرية                     |
 * | history    | essay       | short_answer | أسئلة مقالية + أسئلة قصيرة                   |
 * | accounting | calculation | —            | مسائل محاسبية عملية — حسابي بالكامل           |
 * | business   | essay       | short_answer | أسئلة نظرية ومقالية + دراسة حالة             |
 */
export const SUBJECT_FORMAT_MAP: Record<string, SubjectFormatConfig> = {
  physics: { primary: "calculation", secondary: "short_answer", mixRatio: [3, 2] },
  chemistry: { primary: "calculation", secondary: "mcq", mixRatio: [3, 2] },
  math: { primary: "calculation" },
  biology: { primary: "mcq", secondary: "short_answer", mixRatio: [3, 2] },
  arabic: { primary: "short_answer", secondary: "essay", mixRatio: [3, 2] },
  english: { primary: "short_answer", secondary: "essay", mixRatio: [3, 2] },
  islamic: { primary: "short_answer", secondary: "essay", mixRatio: [3, 2] },
  geography: { primary: "short_answer", secondary: "essay", mixRatio: [3, 2] },
  history: { primary: "essay", secondary: "short_answer", mixRatio: [3, 2] },
  accounting: { primary: "calculation" },
  business: { primary: "essay", secondary: "short_answer", mixRatio: [3, 2] },
};

/**
 * Returns the ordered list of question formats for a subject.
 * Falls back to `['mcq']` for unknown subjects (safe default).
 */
export function getFormatsForSubject(slug: string): QuestionType[] {
  const config = SUBJECT_FORMAT_MAP[slug];
  if (!config) return ["mcq"];
  if (config.secondary) return [config.primary, config.secondary];
  return [config.primary];
}

// ---------------------------------------------------------------------------
// Generated Question Interfaces (AI output shapes)
// ---------------------------------------------------------------------------

/** Base fields shared by all generated question types */
interface GeneratedQuestionBase {
  question: string;
  explanation: string;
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

/** Calculation — step-by-step math/physics/accounting with LaTeX */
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
