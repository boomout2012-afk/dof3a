import { describe, it, expect } from "vitest";
import {
  buildChatPrompt,
  buildQuizPrompt,
  buildStudyGuidePrompt,
  buildGradingPrompt,
  getQuizFormatInstructions,
  getPromptLanguage,
  ChunkWithMeta,
  CHAT_SYSTEM_PROMPT,
  STUDY_GUIDE_PROMPT,
  SUBJECT_CURRICULUM_MAP,
} from "../prompts";
import type { QuestionType } from "@/lib/quiz-types";

describe("buildChatPrompt", () => {
  describe("citation formatting with metadata", () => {
    it("includes chapter and page when both present", () => {
      const chunks: ChunkWithMeta[] = [
        { content: "محتوى الفقرة الأولى", chapter: "الفصل الثالث", pageNumber: 45 },
      ];
      const result = buildChatPrompt(chunks);
      expect(result).toContain("[الفصل الثالث — صفحة 45]");
      expect(result).toContain("محتوى الفقرة الأولى");
    });

    it("includes only chapter when pageNumber is null", () => {
      const chunks: ChunkWithMeta[] = [
        { content: "محتوى بدون صفحة", chapter: "الباب الأول", pageNumber: null },
      ];
      const result = buildChatPrompt(chunks);
      expect(result).toContain("[الباب الأول]");
      // Label should not include a page indicator — verified by the exact label match above
    });

    it("includes only page when chapter is null", () => {
      const chunks: ChunkWithMeta[] = [
        { content: "محتوى بدون فصل", chapter: null, pageNumber: 12 },
      ];
      const result = buildChatPrompt(chunks);
      expect(result).toContain("[صفحة 12]");
    });

    it("shows only source number when both chapter and page are null", () => {
      const chunks: ChunkWithMeta[] = [
        { content: "محتوى بدون بيانات", chapter: null, pageNumber: null },
      ];
      const result = buildChatPrompt(chunks);
      expect(result).toContain("[مصدر 1]");
      expect(result).not.toContain("الفصل:");
      expect(result).not.toContain("صفحة:");
    });

    it("shows only source number when metadata fields are undefined", () => {
      const chunks: ChunkWithMeta[] = [
        { content: "محتوى بدون بيانات" },
      ];
      const result = buildChatPrompt(chunks);
      expect(result).toContain("[مصدر 1]");
      expect(result).not.toContain("الفصل:");
      expect(result).not.toContain("صفحة:");
    });
  });

  describe("multiple chunks with mixed metadata", () => {
    it("correctly numbers and annotates each chunk", () => {
      const chunks: ChunkWithMeta[] = [
        { content: "نص أول", chapter: "الوحدة الثانية", pageNumber: 10 },
        { content: "نص ثاني", chapter: null, pageNumber: 25 },
        { content: "نص ثالث", chapter: "الفصل الخامس", pageNumber: null },
        { content: "نص رابع", chapter: null, pageNumber: null },
      ];
      const result = buildChatPrompt(chunks);

      expect(result).toContain("[الوحدة الثانية — صفحة 10]");
      expect(result).toContain("[صفحة 25]");
      expect(result).toContain("[الفصل الخامس]");
      expect(result).toContain("[مصدر 4]");

      expect(result).toContain("نص أول");
      expect(result).toContain("نص ثاني");
      expect(result).toContain("نص ثالث");
      expect(result).toContain("نص رابع");
    });

    it("separates chunks with dividers", () => {
      const chunks: ChunkWithMeta[] = [
        { content: "أول", chapter: null, pageNumber: null },
        { content: "ثاني", chapter: null, pageNumber: null },
      ];
      const result = buildChatPrompt(chunks);
      expect(result).toContain("---");
    });
  });

  describe("backward compatibility with plain strings", () => {
    it("accepts plain strings with basic [مصدر N] label", () => {
      const result = buildChatPrompt(["نص عادي بدون بيانات وصفية"]);
      expect(result).toContain("[مصدر 1]");
      expect(result).toContain("نص عادي بدون بيانات وصفية");
    });

    it("handles the fallback 'no content' message as a plain string", () => {
      const fallback = "لا يوجد محتوى من الكتاب المدرسي متاح حالياً.";
      const result = buildChatPrompt([fallback]);
      expect(result).toContain("[مصدر 1]");
      expect(result).toContain(fallback);
    });

    it("handles mixed plain strings and ChunkWithMeta objects", () => {
      const chunks: (string | ChunkWithMeta)[] = [
        { content: "محتوى مع بيانات", chapter: "الفصل الأول", pageNumber: 5 },
        "نص عادي",
      ];
      const result = buildChatPrompt(chunks);
      expect(result).toContain("[الفصل الأول — صفحة 5]");
      expect(result).toContain("[مصدر 2]");
      expect(result).toContain("نص عادي");
    });
  });

  describe("empty chunks array", () => {
    it("produces a prompt with empty context when given no chunks", () => {
      const result = buildChatPrompt([]);
      // Should still contain the system prompt structure
      expect(result).toContain("سياق من الكتاب المدرسي:");
      // The context area (after the header) should have no numbered source blocks
      const contextSection = result.split("سياق من الكتاب المدرسي:")[1];
      expect(contextSection).not.toContain("[مصدر 1");
    });
  });

  describe("system prompt content", () => {
    it("instructs the LLM to cite using source tag labels", () => {
      expect(CHAT_SYSTEM_PROMPT).toContain("نفس التسمية الموجودة في علامات المصدر");
      expect(CHAT_SYSTEM_PROMPT).toContain("صفحة");
      expect(CHAT_SYSTEM_PROMPT).toContain("فصل");
    });

    it("instructs the LLM not to invent page or chapter numbers", () => {
      expect(CHAT_SYSTEM_PROMPT).toContain("لا تخترع أرقام صفحات أو فصول");
    });

    it("includes anti-hallucination reinforcement for citation labels", () => {
      expect(CHAT_SYSTEM_PROMPT).toContain("لا تخترع أسماء فصول أو أرقام صفحات غير موجودة في علامات المصدر");
    });
  });

  describe("edge cases", () => {
    it("handles page number 0 correctly", () => {
      const chunks: ChunkWithMeta[] = [
        { content: "مقدمة", chapter: null, pageNumber: 0 },
      ];
      const result = buildChatPrompt(chunks);
      expect(result).toContain("[صفحة 0]");
    });

    it("handles empty string chapter as falsy (omits it)", () => {
      const chunks: ChunkWithMeta[] = [
        { content: "محتوى", chapter: "", pageNumber: 10 },
      ];
      const result = buildChatPrompt(chunks);
      // Empty string chapter should be omitted
      expect(result).toContain("[صفحة 10]");
    });

    it("handles very long chapter names", () => {
      const longChapter = "الفصل الأول: مقدمة في علم الأحياء والتطور والبيئة";
      const chunks: ChunkWithMeta[] = [
        { content: "محتوى", chapter: longChapter, pageNumber: 1 },
      ];
      const result = buildChatPrompt(chunks);
      expect(result).toContain(longChapter);
    });
  });
});

// ---------------------------------------------------------------------------
// Subject-aware prompt tests
// ---------------------------------------------------------------------------

describe("subject-aware prompts", () => {
  const sampleChunks: ChunkWithMeta[] = [
    { content: "محتوى تجريبي", chapter: "الفصل الأول", pageNumber: 1 },
  ];
  const sampleTexts = ["محتوى تجريبي للاختبار"];

  describe("buildChatPrompt", () => {
    it("includes physics-specific content when subjectSlug is 'physics'", () => {
      const result = buildChatPrompt(sampleChunks, "physics");
      const meta = SUBJECT_CURRICULUM_MAP["physics"];
      // Should contain exam format info from the physics metadata
      expect(result).toContain(meta.examFormat);
      expect(result).toContain("تعليمات خاصة بالمادة");
    });

    it("does NOT include subject addendum when subjectSlug is omitted", () => {
      const result = buildChatPrompt(sampleChunks);
      expect(result).not.toContain("تعليمات خاصة بالمادة");
    });

    it("handles unknown subjectSlug gracefully (no crash, no addendum)", () => {
      const result = buildChatPrompt(sampleChunks, "nonexistent");
      expect(result).not.toContain("تعليمات خاصة بالمادة");
      // Still a valid prompt with context
      expect(result).toContain("محتوى تجريبي");
    });
  });

  describe("buildQuizPrompt", () => {
    it("includes arabic-specific quiz format guidance when subjectSlug is 'arabic'", () => {
      const result = buildQuizPrompt(sampleTexts, 5, "arabic");
      const meta = SUBJECT_CURRICULUM_MAP["arabic"];
      expect(result).toContain(meta.examFormat);
      expect(result).toContain("توجيهات خاصة بنمط أسئلة هذه المادة");
    });

    it("does NOT include subject addendum when subjectSlug is omitted", () => {
      const result = buildQuizPrompt(sampleTexts, 5);
      expect(result).not.toContain("توجيهات خاصة بنمط أسئلة هذه المادة");
    });
  });

  describe("buildStudyGuidePrompt", () => {
    it("includes chemistry curriculum structure when subjectSlug is 'chemistry'", () => {
      const result = buildStudyGuidePrompt(sampleTexts, "الكيمياء العضوية", "chemistry");
      const meta = SUBJECT_CURRICULUM_MAP["chemistry"];
      expect(result).toContain(meta.textbookStructure);
      expect(result).toContain("توجيهات خاصة بالمادة");
    });

    it("does NOT include subject addendum when subjectSlug is omitted", () => {
      const result = buildStudyGuidePrompt(sampleTexts, "موضوع عام");
      expect(result).not.toContain("توجيهات خاصة بالمادة");
    });

    it("contains gendered-address prohibition", () => {
      expect(STUDY_GUIDE_PROMPT).toContain("ابني");
      expect(STUDY_GUIDE_PROMPT).toContain("ابنتي");
    });

    it("contains density directive (no filler)", () => {
      expect(STUDY_GUIDE_PROMPT).toContain("لا حشو");
      expect(STUDY_GUIDE_PROMPT).toContain("مباشراً");
    });
  });

  describe("buildGradingPrompt", () => {
    const baseParams = {
      question: "ما هو قانون نيوتن الثاني؟",
      correctAnswer: "F = ma",
      studentAnswer: "القوة تساوي الكتلة في التسارع",
      explanation: "قانون نيوتن الثاني يربط القوة بالكتلة والتسارع",
    };

    it("includes math-specific grading guidance when subjectSlug is 'math'", () => {
      const result = buildGradingPrompt({ ...baseParams, subjectSlug: "math" });
      const meta = SUBJECT_CURRICULUM_MAP["math"];
      expect(result).toContain(meta.examFormat);
      expect(result).toContain("توجيهات التصحيح لهذه المادة");
    });

    it("does NOT include subject addendum when subjectSlug is omitted", () => {
      const result = buildGradingPrompt(baseParams);
      expect(result).not.toContain("توجيهات التصحيح لهذه المادة");
    });

    it("contains score format instruction (الدرجة)", () => {
      const result = buildGradingPrompt(baseParams);
      expect(result).toContain("الدرجة:");
    });

    it("injects maxScore into the score instruction", () => {
      const result = buildGradingPrompt({ ...baseParams, maxScore: 5 });
      expect(result).toContain("الدرجة: N/5");
    });

    it("defaults to maxScore=2 when omitted (backward compat)", () => {
      const result = buildGradingPrompt(baseParams);
      expect(result).toContain("N/2");
      // Should still be a valid prompt with question content
      expect(result).toContain(baseParams.question);
    });
  });

  describe("LaTeX reinforcement", () => {
    it("reinforces LaTeX for latexHeavy subjects (physics)", () => {
      const result = buildChatPrompt(sampleChunks, "physics");
      expect(result).toContain("LaTeX");
    });

    it("does not reinforce LaTeX for non-latexHeavy subjects (arabic)", () => {
      const result = buildChatPrompt(sampleChunks, "arabic");
      // The subject addendum should not mention LaTeX for arabic
      const addendumSection = result.split("تعليمات خاصة بالمادة")[1];
      expect(addendumSection).not.toContain("LaTeX");
    });
  });
});

// ---------------------------------------------------------------------------
// Topic-focused quiz prompt tests (M004/S02/T01)
// ---------------------------------------------------------------------------

describe("buildQuizPrompt topic focus", () => {
  it("includes topic focus instruction when topic is provided", () => {
    const result = buildQuizPrompt(
      ["context"],
      5,
      "physics",
      { calculation: 3, short_answer: 1, mcq: 1 } as Record<QuestionType, number>,
      "المجالات المغنطيسية"
    );
    expect(result).toContain(
      "ركّز جميع الأسئلة على موضوع: المجالات المغنطيسية"
    );
    expect(result).toContain("تركيز الأسئلة");
  });

  it("omits topic focus instruction when topic is undefined", () => {
    const result = buildQuizPrompt(["context"], 5, "physics", { calculation: 5 } as Record<QuestionType, number>);
    expect(result).not.toContain("تركيز الأسئلة");
  });

  it("omits topic focus instruction when topic is empty string", () => {
    const result = buildQuizPrompt(["context"], 5, "physics", { calculation: 5 } as Record<QuestionType, number>, "");
    expect(result).not.toContain("تركيز الأسئلة");
  });

  it("omits topic focus instruction when topic is whitespace only", () => {
    const result = buildQuizPrompt(
      ["context"],
      5,
      "physics",
      { calculation: 5 } as Record<QuestionType, number>,
      "   "
    );
    expect(result).not.toContain("تركيز الأسئلة");
  });
});

// ---------------------------------------------------------------------------
// Format-aware quiz prompt tests (S05/T02)
// ---------------------------------------------------------------------------

describe("getQuizFormatInstructions", () => {
  it("returns MCQ schema for { mcq: 5 }", () => {
    const result = getQuizFormatInstructions({ mcq: 5 } as Record<QuestionType, number>);
    expect(result).toContain('"type": "mcq"');
    expect(result).toContain('"options"');
    expect(result).toContain('"correctAnswer"');
    expect(result).toContain("5");
    expect(result).not.toContain('"modelAnswer"');
  });

  it("returns calculation schema for { calculation: 3 }", () => {
    const result = getQuizFormatInstructions({ calculation: 3 } as Record<QuestionType, number>);
    expect(result).toContain('"type": "calculation"');
    expect(result).toContain('"steps"');
    expect(result).toContain('"modelAnswer"');
    expect(result).toContain("3");
    expect(result).not.toContain('"options"');
  });

  it("returns short_answer schema for { short_answer: 4 }", () => {
    const result = getQuizFormatInstructions({ short_answer: 4 } as Record<QuestionType, number>);
    expect(result).toContain('"type": "short_answer"');
    expect(result).toContain('"modelAnswer"');
    expect(result).toContain("4");
    expect(result).not.toContain('"steps"');
    expect(result).not.toContain('"rubric"');
  });

  it("returns essay schema for { essay: 2 }", () => {
    const result = getQuizFormatInstructions({ essay: 2 } as Record<QuestionType, number>);
    expect(result).toContain('"type": "essay"');
    expect(result).toContain('"rubric"');
    expect(result).toContain('"modelAnswer"');
    expect(result).toContain("2");
  });

  it("includes per-type counts for { short_answer: 3, essay: 2 }", () => {
    const result = getQuizFormatInstructions({ short_answer: 3, essay: 2 } as Record<QuestionType, number>);
    expect(result).toContain('"type": "short_answer"');
    expect(result).toContain('"type": "essay"');
    expect(result).toContain('"rubric"');
    expect(result).toContain("أنشئ الأسئلة بالتوزيع التالي");
    expect(result).toContain("3");
    expect(result).toContain("2");
  });

  it("includes per-type counts for { calculation: 2, short_answer: 1, mcq: 2 }", () => {
    const result = getQuizFormatInstructions({ calculation: 2, short_answer: 1, mcq: 2 } as Record<QuestionType, number>);
    expect(result).toContain('"type": "calculation"');
    expect(result).toContain('"type": "short_answer"');
    expect(result).toContain('"type": "mcq"');
    expect(result).toContain('"steps"');
    expect(result).toContain("أنشئ الأسئلة بالتوزيع التالي");
  });

  it("filters out types with count=0", () => {
    const result = getQuizFormatInstructions({ mcq: 3, essay: 0 } as Record<QuestionType, number>);
    expect(result).toContain('"type": "mcq"');
    expect(result).not.toContain('"type": "essay"');
    // Should be single-format mode since only mcq has count > 0
    expect(result).toContain("3 أسئلة بنوع");
  });

  it("falls back to MCQ for empty counts map", () => {
    const result = getQuizFormatInstructions({} as Record<QuestionType, number>);
    expect(result).toContain('"type": "mcq"');
    expect(result).toContain('"options"');
  });
});

describe("buildQuizPrompt format-aware", () => {
  const sampleTexts = ["محتوى تجريبي للاختبار"];

  it("includes calculation JSON schema when formatCounts has only calculation", () => {
    const result = buildQuizPrompt(sampleTexts, 5, "physics", { calculation: 5 } as Record<QuestionType, number>);
    expect(result).toContain('"type": "calculation"');
    expect(result).toContain('"steps"');
    expect(result).not.toContain('"options"');
  });

  it("includes both schemas with counts for multi-format", () => {
    const result = buildQuizPrompt(sampleTexts, 5, "arabic", { short_answer: 3, essay: 2 } as Record<QuestionType, number>);
    expect(result).toContain('"type": "short_answer"');
    expect(result).toContain('"type": "essay"');
    expect(result).toContain('"rubric"');
    expect(result).toContain("أنشئ الأسئلة بالتوزيع التالي");
    expect(result).toContain("3");
    expect(result).toContain("2");
  });

  it("defaults to MCQ-only instructions when formatCounts is omitted (backward compat)", () => {
    const result = buildQuizPrompt(sampleTexts, 5);
    expect(result).toContain('"type": "mcq"');
    expect(result).toContain('"options"');
    expect(result).toContain('"correctAnswer"');
    // Should NOT include non-MCQ schemas
    expect(result).not.toContain('"modelAnswer"');
    expect(result).not.toContain('"steps"');
    expect(result).not.toContain('"rubric"');
  });

  it("single format produces count-specific instruction without distribution header", () => {
    const result = buildQuizPrompt(sampleTexts, 5, "math", { calculation: 5 } as Record<QuestionType, number>);
    expect(result).toContain('"type": "calculation"');
    // Single-format prompt should NOT contain multi-format distribution header
    expect(result).not.toContain("أنشئ الأسئلة بالتوزيع التالي");
    expect(result).toContain("5 أسئلة بنوع");
  });

  it("includes the count in the prompt", () => {
    const result = buildQuizPrompt(sampleTexts, 7, "physics", { calculation: 5, mcq: 2 } as Record<QuestionType, number>);
    expect(result).toContain("7");
  });

  it("includes subject addendum when subjectSlug is provided", () => {
    const result = buildQuizPrompt(sampleTexts, 5, "physics", { calculation: 5 } as Record<QuestionType, number>);
    expect(result).toContain("توجيهات خاصة بنمط أسئلة هذه المادة");
  });

  it("injects format instructions into the {format_instructions} placeholder", () => {
    const result = buildQuizPrompt(sampleTexts, 5, undefined, { essay: 5 } as Record<QuestionType, number>);
    // Should NOT contain the raw placeholder
    expect(result).not.toContain("{format_instructions}");
    // Should contain the essay schema
    expect(result).toContain('"type": "essay"');
  });
});

// ---------------------------------------------------------------------------
// French L2 Arabic-first prompt routing (M008/S02)
// ---------------------------------------------------------------------------

describe("French L2 Arabic-first prompts", () => {
  it("getPromptLanguage returns 'ar' for French subject", () => {
    expect(getPromptLanguage("french")).toBe("ar");
  });

  it("getPromptLanguage still returns 'en' for English subjects", () => {
    expect(getPromptLanguage("english")).toBe("en");
    expect(getPromptLanguage("english_literature")).toBe("en");
  });

  it("getPromptLanguage returns 'ar' for Arabic subjects", () => {
    expect(getPromptLanguage("physics")).toBe("ar");
    expect(getPromptLanguage("arabic")).toBe("ar");
    expect(getPromptLanguage()).toBe("ar");
  });

  it("buildQuizPrompt for French produces Arabic output with instructionOverride", () => {
    const result = buildQuizPrompt(["contexte de test"], 5, "french");
    // Should use Arabic quiz template (contains Arabic text)
    expect(result).toContain("توجيهات خاصة بنمط أسئلة هذه المادة");
    // Should contain the instructionOverride about Arabic-first French teaching
    expect(result).toContain("اللغة الفرنسية");
    expect(result).toContain("بالعربية");
    // Should NOT contain French template markers
    expect(result).not.toContain("Consignes");
    expect(result).not.toContain("Créez");
  });

  it("buildChatPrompt for French produces Arabic output with instructionOverride", () => {
    const chunks: ChunkWithMeta[] = [
      { content: "contenu de test", chapter: "Unité 1", pageNumber: 5 },
    ];
    const result = buildChatPrompt(chunks, "french");
    // Should use Arabic chat template
    expect(result).toContain("تعليمات خاصة بالمادة");
    // Should contain instructionOverride
    expect(result).toContain("اللغة الفرنسية");
    // Should NOT contain French template markers
    expect(result).not.toContain("Votre identité");
    expect(result).not.toContain("Répondez");
  });

  it("French SUBJECT_CURRICULUM_MAP entry has instructionOverride", () => {
    const meta = SUBJECT_CURRICULUM_MAP["french"];
    expect(meta).toBeDefined();
    expect(meta.instructionOverride).toBeDefined();
    expect(meta.instructionOverride).toContain("الفرنسية");
  });
});
