import { describe, it, expect } from "vitest";
import { validateQuestions } from "@/lib/quiz-validator";
import type { GeneratedQuestion, GeneratedMCQ, GeneratedShortAnswer } from "@/lib/quiz-types";

// ---------------------------------------------------------------------------
// Helpers — factory functions for test questions
// ---------------------------------------------------------------------------

function makeMCQ(overrides: Partial<GeneratedMCQ> = {}): GeneratedMCQ {
  return {
    type: "mcq",
    question: "ما هو قانون نيوتن الثاني؟",
    options: { A: "F=ma", B: "F=mv", C: "F=mg", D: "F=mc²" },
    correctAnswer: "A",
    explanation: "القوة تساوي الكتلة في التسارع",
    ...overrides,
  };
}

function makeShortAnswer(overrides: Partial<GeneratedShortAnswer> = {}): GeneratedShortAnswer {
  return {
    type: "short_answer",
    question: "عرّف الخلية النباتية",
    modelAnswer: "الخلية النباتية هي الوحدة الأساسية في بنية النبات",
    maxScore: 2,
    explanation: "",
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("validateQuestions", () => {
  // ------ empty_question ------

  describe("empty_question", () => {
    it("rejects a question with empty string text", () => {
      const q = makeMCQ({ question: "" });
      const { valid, rejected } = validateQuestions([q]);
      expect(valid).toHaveLength(0);
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toBe("empty_question");
    });

    it("rejects a question with whitespace-only text", () => {
      const q = makeShortAnswer({ question: "   \t\n  " });
      const { valid, rejected } = validateQuestions([q]);
      expect(valid).toHaveLength(0);
      expect(rejected[0].reason).toBe("empty_question");
    });

    it("passes a question with real text", () => {
      const q = makeShortAnswer({ question: "ما هو الضوء؟" });
      const { valid, rejected } = validateQuestions([q]);
      expect(valid).toHaveLength(1);
      expect(rejected).toHaveLength(0);
    });
  });

  // ------ orphan_text_reference ------

  describe("orphan_text_reference", () => {
    const orphanPhrases = [
      "النص التالي",
      "الفقرة أعلاه",
      "القطعة",
      "ما تحته خط",
      "النص أعلاه",
      "اقرأ القطعة",
      "اقرأ النص",
    ];

    for (const phrase of orphanPhrases) {
      it(`rejects question containing "${phrase}"`, () => {
        const q = makeShortAnswer({ question: `بناءً على ${phrase} أجب عن السؤال` });
        const { valid, rejected } = validateQuestions([q]);
        expect(valid).toHaveLength(0);
        expect(rejected).toHaveLength(1);
        expect(rejected[0].reason).toBe("orphan_text_reference");
      });
    }

    it("rejects 'اقرأ النص التالي ثم أجب'", () => {
      const q = makeShortAnswer({ question: "اقرأ النص التالي ثم أجب" });
      const { valid, rejected } = validateQuestions([q]);
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toBe("orphan_text_reference");
    });

    it("passes a normal curriculum question without text references", () => {
      const q = makeShortAnswer({ question: "ما هو قانون نيوتن الثاني؟" });
      const { valid, rejected } = validateQuestions([q]);
      expect(valid).toHaveLength(1);
      expect(rejected).toHaveLength(0);
    });
  });

  // ------ extraction_from_absent_text ------

  describe("extraction_from_absent_text", () => {
    const extractionPhrases = [
      "استخرج من النص",
      "استخرج من الفقرة",
      "استخرج من الدرس",
    ];

    for (const phrase of extractionPhrases) {
      it(`rejects question containing "${phrase}"`, () => {
        const q = makeShortAnswer({ question: `${phrase} فاعلاً ومفعولاً به` });
        const { valid, rejected } = validateQuestions([q]);
        expect(rejected).toHaveLength(1);
        expect(rejected[0].reason).toBe("extraction_from_absent_text");
      });
    }

    it("passes a question about extraction as a chemistry concept", () => {
      const q = makeShortAnswer({ question: "ما هي طريقة الاستخلاص بالمذيبات؟" });
      const { valid, rejected } = validateQuestions([q]);
      expect(valid).toHaveLength(1);
      expect(rejected).toHaveLength(0);
    });
  });

  // ------ book_metadata_question ------

  describe("book_metadata_question", () => {
    const metadataPhrases = [
      "عدد الدروس",
      "مقدمة الكتاب",
      "فهرس الكتاب",
      "مؤلف الكتاب",
      "هدف الكتاب",
      "الفئة المستهدفة",
    ];

    for (const phrase of metadataPhrases) {
      it(`rejects question containing "${phrase}"`, () => {
        const q = makeMCQ({ question: `ما هو ${phrase}؟` });
        const { valid, rejected } = validateQuestions([q]);
        expect(rejected).toHaveLength(1);
        expect(rejected[0].reason).toBe("book_metadata_question");
      });
    }

    it("rejects 'ما هو عدد الدروس في الكتاب'", () => {
      const q = makeMCQ({ question: "ما هو عدد الدروس في الكتاب" });
      const { valid, rejected } = validateQuestions([q]);
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toBe("book_metadata_question");
    });

    it("passes a question about actual curriculum content", () => {
      const q = makeMCQ({ question: "ما هي وحدة قياس القوة في النظام الدولي؟" });
      const { valid, rejected } = validateQuestions([q]);
      expect(valid).toHaveLength(1);
      expect(rejected).toHaveLength(0);
    });
  });

  // ------ invalid_mcq_options ------

  describe("invalid_mcq_options", () => {
    it("rejects MCQ with fewer than 4 options", () => {
      const q = makeMCQ({
        options: { A: "خيار أ", B: "خيار ب", C: "خيار ج" },
      });
      const { valid, rejected } = validateQuestions([q]);
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toBe("invalid_mcq_options");
    });

    it("rejects MCQ with an empty option value", () => {
      const q = makeMCQ({
        options: { A: "خيار أ", B: "", C: "خيار ج", D: "خيار د" },
      });
      const { valid, rejected } = validateQuestions([q]);
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toBe("invalid_mcq_options");
    });

    it("rejects MCQ with a whitespace-only option value", () => {
      const q = makeMCQ({
        options: { A: "خيار أ", B: "خيار ب", C: "  ", D: "خيار د" },
      });
      const { valid, rejected } = validateQuestions([q]);
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toBe("invalid_mcq_options");
    });

    it("rejects MCQ with null options", () => {
      const q = makeMCQ({ options: null as unknown as Record<string, string> });
      const { valid, rejected } = validateQuestions([q]);
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toBe("invalid_mcq_options");
    });

    it("passes MCQ with exactly 4 non-empty options", () => {
      const q = makeMCQ(); // default has 4 valid options
      const { valid, rejected } = validateQuestions([q]);
      expect(valid).toHaveLength(1);
      expect(rejected).toHaveLength(0);
    });

    it("passes MCQ with more than 4 options", () => {
      const q = makeMCQ({
        options: { A: "خيار أ", B: "خيار ب", C: "خيار ج", D: "خيار د", E: "خيار هـ" },
      });
      const { valid, rejected } = validateQuestions([q]);
      expect(valid).toHaveLength(1);
      expect(rejected).toHaveLength(0);
    });

    it("does NOT apply MCQ option check to short_answer questions", () => {
      // short_answer has no options — should not trigger invalid_mcq_options
      const q = makeShortAnswer();
      const { valid, rejected } = validateQuestions([q]);
      expect(valid).toHaveLength(1);
      expect(rejected).toHaveLength(0);
    });
  });

  // ------ Batch scenarios ------

  describe("batch scenarios", () => {
    it("splits mixed batch: 3 valid, 2 rejected", () => {
      const questions: GeneratedQuestion[] = [
        makeMCQ({ question: "ما هي سرعة الضوء؟" }),
        makeShortAnswer({ question: "اقرأ النص التالي ثم أجب" }),  // orphan
        makeMCQ({ question: "ما وحدة قياس التيار الكهربائي؟" }),
        makeShortAnswer({ question: "ما هو عدد الدروس في الكتاب" }), // metadata
        makeMCQ({ question: "ما هو العدد الذري للهيدروجين؟" }),
      ];
      const { valid, rejected } = validateQuestions(questions);
      expect(valid).toHaveLength(3);
      expect(rejected).toHaveLength(2);
      expect(rejected.map((r) => r.reason)).toEqual([
        "orphan_text_reference",
        "book_metadata_question",
      ]);
    });

    it("returns all valid when no questions are problematic", () => {
      const questions: GeneratedQuestion[] = [
        makeMCQ({ question: "ما هو الرقم الهيدروجيني للماء النقي؟" }),
        makeShortAnswer({ question: "عرّف المقاومة الكهربائية" }),
        makeMCQ({ question: "ما هو العنصر الأكثر وفرة في القشرة الأرضية؟" }),
      ];
      const { valid, rejected } = validateQuestions(questions);
      expect(valid).toHaveLength(3);
      expect(rejected).toHaveLength(0);
    });

    it("returns all rejected when every question is bad", () => {
      const questions: GeneratedQuestion[] = [
        makeMCQ({ question: "" }),                                    // empty
        makeShortAnswer({ question: "استخرج من النص الفاعل" }),        // extraction
        makeMCQ({ question: "ما هو مؤلف الكتاب؟" }),                  // metadata
      ];
      const { valid, rejected } = validateQuestions(questions);
      expect(valid).toHaveLength(0);
      expect(rejected).toHaveLength(3);
    });

    it("returns both empty arrays for empty input", () => {
      const { valid, rejected } = validateQuestions([]);
      expect(valid).toHaveLength(0);
      expect(rejected).toHaveLength(0);
    });
  });

  // ------ off_syllabus ------

  describe("off_syllabus", () => {
    it("passes an on-topic Physics question", () => {
      const q = makeMCQ({
        question: "ما هو قانون نيوتن الثاني؟",
        topic: "قوانين نيوتن",
      } as Partial<GeneratedMCQ>);
      const { valid, rejected } = validateQuestions([q], "physics");
      expect(valid).toHaveLength(1);
      expect(rejected).toHaveLength(0);
    });

    it("rejects an off-topic Physics question", () => {
      const q = makeMCQ({
        question: "ما هي عاصمة السودان؟",
        topic: "الجغرافيا السياسية",
      } as Partial<GeneratedMCQ>);
      const { valid, rejected } = validateQuestions([q], "physics");
      expect(valid).toHaveLength(0);
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toBe("off_syllabus");
    });

    it("handles alef/hamza normalization in topic matching", () => {
      // "الأحماض" with hamza vs keyTopic "الأحماض والقواعد والأملاح"
      const q = makeShortAnswer({
        question: "عرّف الأحماض",
        topic: "الاحماض والقواعد والاملاح",
      } as Partial<GeneratedShortAnswer>);
      const { valid, rejected } = validateQuestions([q], "chemistry");
      expect(valid).toHaveLength(1);
      expect(rejected).toHaveLength(0);
    });

    it("falls back to pass when topic field is empty/missing", () => {
      const q = makeMCQ({ question: "ما هو العدد الذري؟" });
      // No topic field — should pass (graceful fallback)
      const { valid, rejected } = validateQuestions([q], "chemistry");
      expect(valid).toHaveLength(1);
      expect(rejected).toHaveLength(0);
    });

    it("skips off_syllabus check when no subjectSlug provided", () => {
      const q = makeMCQ({
        question: "ما هي عاصمة السودان؟",
        topic: "الجغرافيا السياسية",
      } as Partial<GeneratedMCQ>);
      // No subjectSlug — should pass (no keyTopics to check against)
      const { valid, rejected } = validateQuestions([q]);
      expect(valid).toHaveLength(1);
      expect(rejected).toHaveLength(0);
    });
  });

  // ------ Priority / ordering ------

  describe("rejection priority", () => {
    it("empty_question takes priority over orphan text reference", () => {
      // A question that is both empty AND has orphan text can't happen (empty check is first)
      const q = makeMCQ({ question: "" });
      const { rejected } = validateQuestions([q]);
      expect(rejected[0].reason).toBe("empty_question");
    });

    it("orphan_text_reference takes priority over extraction pattern", () => {
      // "اقرأ النص" matches orphan first, even though "استخرج من النص" is also possible
      const q = makeShortAnswer({ question: "اقرأ النص واستخرج من النص الفاعل" });
      const { rejected } = validateQuestions([q]);
      expect(rejected[0].reason).toBe("orphan_text_reference");
    });
  });
});
