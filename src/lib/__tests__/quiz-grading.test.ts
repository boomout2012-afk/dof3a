import { describe, it, expect } from "vitest";
import { parseGradingResponse } from "../quiz-grading";

describe("parseGradingResponse", () => {
  // --- Explicit score extraction ---

  it('extracts score from "الدرجة: 3/5"', () => {
    const result = parseGradingResponse(
      "إجابة جيدة. الدرجة: 3/5. تحتاج مراجعة النقطة الأخيرة.",
      5
    );
    expect(result.score).toBe(3);
    expect(result.feedback).toContain("إجابة جيدة");
  });

  it('extracts score from "الدرجة: 2"', () => {
    const result = parseGradingResponse(
      "الدرجة: 2\nالإجابة تحتاج تفصيل أكثر.",
      3
    );
    expect(result.score).toBe(2);
  });

  it('extracts score from "Score: 4/5"', () => {
    const result = parseGradingResponse("Good work. Score: 4/5", 5);
    expect(result.score).toBe(4);
  });

  it("extracts from standalone fraction N/M", () => {
    const result = parseGradingResponse("الإجابة جيدة 2/3", 3);
    expect(result.score).toBe(2);
  });

  it("handles decimal scores", () => {
    const result = parseGradingResponse("الدرجة: 2.5/5", 5);
    expect(result.score).toBe(2.5);
  });

  // --- Clamping ---

  it("clamps score to maxScore when AI returns higher", () => {
    const result = parseGradingResponse("الدرجة: 10/5", 5);
    expect(result.score).toBe(5);
  });

  it("clamps negative scores to 0", () => {
    // Shouldn't happen naturally, but the regex could match 0
    const result = parseGradingResponse("الدرجة: 0/5", 5);
    expect(result.score).toBe(0);
  });

  // --- Sentiment heuristic ---

  it("gives full score for positive sentiment with no explicit score", () => {
    const result = parseGradingResponse(
      "أحسنت! إجابة ممتازة وشاملة.",
      5
    );
    expect(result.score).toBe(5);
  });

  it("gives half score for partial sentiment", () => {
    const result = parseGradingResponse(
      "الإجابة صحيحة جزئياً. ذكرت النقطة الأولى لكن نسيت الثانية.",
      4
    );
    expect(result.score).toBe(2);
  });

  it("gives 0 for negative sentiment", () => {
    const result = parseGradingResponse(
      "إجابة غير صحيحة. الصحيح هو أن...",
      5
    );
    expect(result.score).toBe(0);
  });

  it("prefers negative over positive when both appear", () => {
    // Edge case: response contains both positive and negative markers
    // "هذه الإجابة خطأ" = "This answer is wrong" — negative should win
    const result = parseGradingResponse(
      "هذه الإجابة خطأ والصحيح هو...",
      3
    );
    expect(result.score).toBe(0);
  });

  // --- Edge cases ---

  it("returns 0 with empty feedback for empty response", () => {
    const result = parseGradingResponse("", 5);
    expect(result.score).toBe(0);
    expect(result.feedback).toBe("");
  });

  it("returns 0 with empty feedback for whitespace-only response", () => {
    const result = parseGradingResponse("   \n  ", 5);
    expect(result.score).toBe(0);
    expect(result.feedback).toBe("");
  });

  it("returns 0 (fallback) for response with no score or sentiment", () => {
    const result = parseGradingResponse(
      "الطالب ذكر بعض النقاط. يمكن تحسين الإجابة.",
      5
    );
    expect(result.score).toBe(0);
    expect(result.feedback).toContain("الطالب ذكر");
  });

  it("always returns the full response as feedback", () => {
    const response = "الدرجة: 3/5\nالإجابة جيدة لكن ناقصة.";
    const result = parseGradingResponse(response, 5);
    expect(result.feedback).toBe(response);
  });

  it("handles maxScore of 1 correctly", () => {
    const result = parseGradingResponse("إجابة صحيح", 1);
    expect(result.score).toBe(1);
  });

  it("handles Arabic typo الدرجه (ta marbuta vs ha)", () => {
    const result = parseGradingResponse("الدرجه: 4/5", 5);
    expect(result.score).toBe(4);
  });
});
