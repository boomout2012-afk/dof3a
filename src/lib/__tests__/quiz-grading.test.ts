import { describe, it, expect } from "vitest";
import { getSavedQuestionScore, InvalidGradingResponseError, parseGradingResponse } from "../quiz-grading";

describe("parseGradingResponse", () => {
  it.each([
    ["إجابة جيدة. الدرجة: 3/5. تحتاج مراجعة.", 3],
    ["الدرجة: 2\nالإجابة تحتاج تفصيل أكثر.", 2],
    ["Good work. Score: 4/5\nReview the last point.", 4],
    ["**Score:** 2.5/5", 2.5],
    ["**Score**: 3/5", 3],
    ["Score: 3/5, good work.", 3],
    ["الدرجه = ٤ / ٥", 4],
    ["الدرجة: ۲٫۵/۵", 2.5],
    ["الدرجة: \u200f٠/٥\nإجابة غير صحيحة.", 0],
  ])("reads an explicit valid score from %s", (response, score) => {
    expect(parseGradingResponse(response, 5)).toEqual({ score, feedback: response });
  });

  it.each([
    "", "   \n ", "أحسنت! إجابة ممتازة وشاملة.", "إجابة غير صحيحة.",
    "الإجابة صحيحة جزئياً.", "الطالب ذكر بعض النقاط.", "2/5",
    "The answer contains 2/5 of the cells.", "الدرجة: N/5",
    "Score: 10/5", "Score: -1/5", "Score: 2/0", "Score: 2/10",
    "Score: 2/5/6", "Score: 2/unknown", "Score: 2e3",
    "Score: 2..5", "Score: 20%", "Score: 2/5 Score: 3/5",
    "Score: 2-3/5", "Score: 2 or 3/5", "الدرجة: 2 أو 3/5",
    "Score: 2,5/5", "Score: 2 3/5",
    "I cannot grade this answer. For example, Score: 0/5.",
    "لا أستطيع تقييم الإجابة. الدرجة: 0/5",
  ])("rejects untrusted grading output instead of saving a guessed grade: %s", (response) => {
    expect(() => parseGradingResponse(response, 5)).toThrow(InvalidGradingResponseError);
  });

  it.each([0, -1, NaN, Infinity])("rejects invalid maximum %s", (maximum) => {
    expect(() => parseGradingResponse("Score: 0", maximum)).toThrow(InvalidGradingResponseError);
  });

  it("retains trimmed original feedback and supports a one-point maximum", () => {
    expect(parseGradingResponse("  الدرجة: ١/١\nأحسنت!  ", 1)).toEqual({
      score: 1, feedback: "الدرجة: ١/١\nأحسنت!",
    });
  });
});

describe("saved question grades", () => {
  const question = { question_type: "essay", earned_score: null, max_score: 5, user_answer: "answer", correct_answer: "model", grading_feedback: "إجابة غير صحيحة" };
  it("always displays the authoritative saved score even with malformed old feedback", () => {
    expect(getSavedQuestionScore({ ...question, earned_score: 4 })).toEqual({ score: 4, maxScore: 5 });
  });
  it("preserves a saved zero rather than reinterpreting positive feedback", () => {
    expect(getSavedQuestionScore({ ...question, earned_score: 0, grading_feedback: "Score: 5/5" }).score).toBe(0);
  });
  it("reads valid explicit legacy Arabic grades", () => {
    expect(getSavedQuestionScore({ ...question, grading_feedback: "الدرجة: ٣/٥" }).score).toBe(3);
  });
  it("marks missing or malformed legacy grades unavailable instead of zero", () => {
    expect(getSavedQuestionScore(question).score).toBeNull();
    expect(getSavedQuestionScore({ ...question, grading_feedback: null }).score).toBeNull();
  });
  it("can determine a legacy MCQ score directly from its saved answer", () => {
    expect(getSavedQuestionScore({ ...question, question_type: "mcq", user_answer: "model" }).score).toBe(5);
  });
});
