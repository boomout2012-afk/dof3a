// ---------------------------------------------------------------------------
// Post-generation Quiz Question Validator
// ---------------------------------------------------------------------------
// Pure-function validator that catches common LLM output problems:
// - Questions referencing absent reading passages or text excerpts
// - Questions about book metadata instead of curriculum content
// - Malformed MCQ options (missing or empty)
// - Empty question text
//
// Runs AFTER JSON normalization — receives typed GeneratedQuestion objects.
// ---------------------------------------------------------------------------

import type { GeneratedQuestion, GeneratedMCQ } from "@/lib/quiz-types";

/** Reasons a question can be rejected. */
export type RejectionReason =
  | "orphan_text_reference"
  | "extraction_from_absent_text"
  | "book_metadata_question"
  | "invalid_mcq_options"
  | "empty_question";

export interface RejectedQuestion {
  question: GeneratedQuestion;
  reason: RejectionReason;
}

export interface ValidationResult {
  valid: GeneratedQuestion[];
  rejected: RejectedQuestion[];
}

// ---------------------------------------------------------------------------
// Rejection patterns — Arabic strings checked via .includes()
// ---------------------------------------------------------------------------

/** Phrases that imply a reading passage the student doesn't have. */
const ORPHAN_TEXT_PATTERNS = [
  "النص التالي",
  "الفقرة أعلاه",
  "القطعة",
  "ما تحته خط",
  "النص أعلاه",
  "اقرأ القطعة",
  "اقرأ النص",
];

/** Phrases asking the student to extract from a text they can't see. */
const EXTRACTION_PATTERNS = [
  "استخرج من النص",
  "استخرج من الفقرة",
  "استخرج من الدرس",
];

/** Phrases about book structure rather than curriculum knowledge. */
const BOOK_METADATA_PATTERNS = [
  "عدد الدروس",
  "مقدمة الكتاب",
  "فهرس الكتاب",
  "مؤلف الكتاب",
  "هدف الكتاب",
  "الفئة المستهدفة",
];

// ---------------------------------------------------------------------------
// Core validator
// ---------------------------------------------------------------------------

/**
 * Validates an array of generated questions, partitioning them into valid
 * questions and rejected questions with reasons.
 *
 * Checks are applied in order; a question is rejected on the first match.
 */
export function validateQuestions(questions: GeneratedQuestion[]): ValidationResult {
  const valid: GeneratedQuestion[] = [];
  const rejected: RejectedQuestion[] = [];

  for (const q of questions) {
    const reason = getFirstRejectionReason(q);
    if (reason) {
      rejected.push({ question: q, reason });
    } else {
      valid.push(q);
    }
  }

  return { valid, rejected };
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function getFirstRejectionReason(q: GeneratedQuestion): RejectionReason | null {
  const text = q.question;

  // 1. Empty question text
  if (!text || !text.trim()) {
    return "empty_question";
  }

  // 2. Orphan text references
  for (const pattern of ORPHAN_TEXT_PATTERNS) {
    if (text.includes(pattern)) {
      return "orphan_text_reference";
    }
  }

  // 3. Extraction from absent text
  for (const pattern of EXTRACTION_PATTERNS) {
    if (text.includes(pattern)) {
      return "extraction_from_absent_text";
    }
  }

  // 4. Book metadata questions
  for (const pattern of BOOK_METADATA_PATTERNS) {
    if (text.includes(pattern)) {
      return "book_metadata_question";
    }
  }

  // 5. Invalid MCQ options
  if (q.type === "mcq") {
    const mcq = q as GeneratedMCQ;
    if (!mcq.options || Object.keys(mcq.options).length < 4) {
      return "invalid_mcq_options";
    }
    for (const value of Object.values(mcq.options)) {
      if (!value || !value.trim()) {
        return "invalid_mcq_options";
      }
    }
  }

  return null;
}
