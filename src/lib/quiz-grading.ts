/** Invalid model output must remain ungraded, rather than becoming a saved zero. */
export class InvalidGradingResponseError extends Error {
  constructor() {
    super("The grading response did not contain one valid explicit score");
    this.name = "InvalidGradingResponseError";
  }
}

/** Read only an explicit score; feedback sentiment and incidental fractions are not grades. */
export function parseGradingResponse(
  response: string,
  maxScore: number,
): { score: number; feedback: string } {
  const feedback = response.trim();
  const normalized = feedback
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, ".")
    .replace(/[\u200e\u200f\u061c]/g, "");
  const labels = [...normalized.matchAll(/(?:^|[\s*])(?:الدرجة|الدرجه|Score)(?:\*{1,2})?\s*[:=]\s*/gi)];
  const refusal = /\b(?:cannot|can't|unable to)\s+(?:grade|assess|evaluate)|(?:لا أستطيع|لا يمكنني|يتعذر|تعذر)\s+(?:تصحيح|تقييم)/i;
  if (!Number.isFinite(maxScore) || maxScore <= 0 || labels.length !== 1 || refusal.test(normalized)) {
    throw new InvalidGradingResponseError();
  }

  const label = labels[0];
  // Allow ordinary Markdown around the label, but never guess a malformed numeric token.
  const remainder = normalized.slice(label.index! + label[0].length).replace(/^\*{1,2}\s*/, "");
  const match = remainder.match(/^([+-]?\d+(?:\.\d+)?)(?:\s*\/\s*([+-]?\d+(?:\.\d+)?))?/);
  const tail = match ? remainder.slice(match[0].length) : "";
  if (!match || /^[\d\w]|^\s*[/٪%٫٬]|^\s*,\s*\d|^\.(?:\d|\.)/.test(tail)
    || /^\s*(?:[-–—+]\s*\d|(?:or|to|أو|او|إلى|الى)\s+\d)|^\s+\d/i.test(tail)) {
    throw new InvalidGradingResponseError();
  }
  const score = Number(match[1]);
  const denominator = match[2] === undefined ? maxScore : Number(match[2]);
  if (!Number.isFinite(score) || score < 0 || score > maxScore || denominator !== maxScore) {
    throw new InvalidGradingResponseError();
  }
  return { score, feedback };
}

/** Display old results safely without changing or guessing a persisted grade. */
export function getSavedQuestionScore(question: {
  question_type: string;
  earned_score: number | null;
  max_score: number;
  user_answer: string | null;
  correct_answer: string;
  grading_feedback: string | null;
}): { score: number | null; maxScore: number } {
  const maxScore = question.max_score ?? (question.question_type === "mcq" ? 1 : 2);
  if (question.earned_score !== null && question.earned_score !== undefined) {
    return { score: question.earned_score, maxScore };
  }
  if (question.question_type === "mcq" && question.user_answer !== null) {
    return { score: question.user_answer === question.correct_answer ? maxScore : 0, maxScore };
  }
  if (question.grading_feedback) {
    try {
      return { score: parseGradingResponse(question.grading_feedback, maxScore).score, maxScore };
    } catch {
      // Legacy free-form feedback remains readable even if it has no reliable grade.
    }
  }
  return { score: null, maxScore };
}
