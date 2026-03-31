import { describe, it, expect } from "vitest";
import {
  getFormatsForSubject,
  calculateFormatCounts,
  SUBJECT_FORMAT_MAP,
  type QuestionType,
} from "@/lib/quiz-types";

describe("SUBJECT_FORMAT_MAP", () => {
  const expectedSubjects = [
    // Common
    "arabic",
    "english",
    "islamic",
    // Sciences — mandatory
    "math",
    "physics",
    "chemistry",
    // Sciences — electives
    "biology",
    "computer_science",
    "engineering",
    "family_science",
    // Arts — mandatory
    "math_basic",
    "geography",
    "history",
    // Arts — electives
    "islamic_studies",
    "english_literature",
    "french",
    // Shared elective
    "arts_design",
  ];

  it("has entries for all 17 subjects", () => {
    for (const slug of expectedSubjects) {
      expect(SUBJECT_FORMAT_MAP[slug]).toBeDefined();
    }
    expect(Object.keys(SUBJECT_FORMAT_MAP)).toHaveLength(17);
  });

  it("every entry has a valid primary QuestionType", () => {
    const validTypes: QuestionType[] = [
      "mcq",
      "short_answer",
      "essay",
      "calculation",
    ];
    for (const [slug, config] of Object.entries(SUBJECT_FORMAT_MAP)) {
      expect(validTypes).toContain(config.primary);
      if (config.secondary) {
        expect(validTypes).toContain(config.secondary);
      }
    }
  });
});

describe("getFormatsForSubject", () => {
  it("physics → [calculation, short_answer, mcq]", () => {
    expect(getFormatsForSubject("physics")).toEqual([
      "calculation",
      "short_answer",
      "mcq",
    ]);
  });

  it("arabic → [short_answer, essay, mcq]", () => {
    expect(getFormatsForSubject("arabic")).toEqual(["short_answer", "essay", "mcq"]);
  });

  it("math → [calculation, mcq]", () => {
    expect(getFormatsForSubject("math")).toEqual(["calculation", "mcq"]);
  });

  it("biology → [short_answer, mcq] (already has mcq)", () => {
    expect(getFormatsForSubject("biology")).toEqual(["short_answer", "mcq"]);
  });

  it("unknown subject → [mcq] (safe default)", () => {
    expect(getFormatsForSubject("unknown")).toEqual(["mcq"]);
    expect(getFormatsForSubject("")).toEqual(["mcq"]);
    expect(getFormatsForSubject("nonexistent")).toEqual(["mcq"]);
  });

  it("chemistry → [calculation, short_answer, mcq]", () => {
    expect(getFormatsForSubject("chemistry")).toEqual(["calculation", "short_answer", "mcq"]);
  });

  it("english → [short_answer, essay, mcq]", () => {
    expect(getFormatsForSubject("english")).toEqual(["short_answer", "essay", "mcq"]);
  });

  it("islamic → [short_answer, essay, mcq]", () => {
    expect(getFormatsForSubject("islamic")).toEqual(["short_answer", "essay", "mcq"]);
  });

  it("geography → [short_answer, essay, mcq]", () => {
    expect(getFormatsForSubject("geography")).toEqual([
      "short_answer",
      "essay",
      "mcq",
    ]);
  });

  it("history → [short_answer, essay, mcq]", () => {
    expect(getFormatsForSubject("history")).toEqual(["short_answer", "essay", "mcq"]);
  });

  it("computer_science → [short_answer, calculation, mcq]", () => {
    expect(getFormatsForSubject("computer_science")).toEqual([
      "short_answer",
      "calculation",
      "mcq",
    ]);
  });

  it("engineering → [calculation, short_answer, mcq]", () => {
    expect(getFormatsForSubject("engineering")).toEqual([
      "calculation",
      "short_answer",
      "mcq",
    ]);
  });

  it("family_science → [short_answer, essay, mcq]", () => {
    expect(getFormatsForSubject("family_science")).toEqual([
      "short_answer",
      "essay",
      "mcq",
    ]);
  });

  it("math_basic → [calculation, mcq]", () => {
    expect(getFormatsForSubject("math_basic")).toEqual(["calculation", "mcq"]);
  });

  it("islamic_studies → [short_answer, essay, mcq]", () => {
    expect(getFormatsForSubject("islamic_studies")).toEqual([
      "short_answer",
      "essay",
      "mcq",
    ]);
  });

  it("french → [short_answer, essay, mcq]", () => {
    expect(getFormatsForSubject("french")).toEqual(["short_answer", "essay", "mcq"]);
  });

  it("english_literature → [mcq, short_answer] (already has mcq)", () => {
    expect(getFormatsForSubject("english_literature")).toEqual([
      "mcq",
      "short_answer",
    ]);
  });

  it("arts_design → [essay, short_answer, mcq]", () => {
    expect(getFormatsForSubject("arts_design")).toEqual([
      "essay",
      "short_answer",
      "mcq",
    ]);
  });
});

// ---------------------------------------------------------------------------
// calculateFormatCounts tests
// ---------------------------------------------------------------------------

describe("calculateFormatCounts", () => {
  it("physics count=5 → ~2 MCQ, ~2 calculation, ~1 short_answer", () => {
    const result = calculateFormatCounts("physics", 5);
    expect(result.mcq).toBe(2); // round(5*0.3) = 2
    // remaining=3, split by mixRatio [3,2]: round(3*3/5)=2, 3-2=1
    expect(result.calculation).toBe(2);
    expect(result.short_answer).toBe(1);
    // Total should equal original count
    expect(result.mcq + result.calculation + result.short_answer).toBe(5);
  });

  it("count=1 → all MCQ (max(1, round(0.3))=1, remaining=0)", () => {
    const result = calculateFormatCounts("physics", 1);
    expect(result.mcq).toBe(1);
    expect(result.calculation).toBe(0);
    expect(result.short_answer).toBe(0);
  });

  it("math count=3 → 1 MCQ + 2 calculation", () => {
    const result = calculateFormatCounts("math", 3);
    expect(result.mcq).toBe(1); // max(1, round(0.9)) = 1
    expect(result.calculation).toBe(2);
    expect(result.mcq + result.calculation).toBe(3);
  });

  it("arabic count=10 → 3 MCQ + split short_answer/essay", () => {
    const result = calculateFormatCounts("arabic", 10);
    expect(result.mcq).toBe(3); // round(10*0.3)=3
    // remaining=7, mixRatio [3,2]: round(7*3/5)=4, 7-4=3
    expect(result.short_answer).toBe(4);
    expect(result.essay).toBe(3);
    expect(result.mcq + result.short_answer + result.essay).toBe(10);
  });

  it("biology count=5 → 2 MCQ + 3 short_answer (already has mcq in config)", () => {
    const result = calculateFormatCounts("biology", 5);
    expect(result.mcq).toBe(2);
    expect(result.short_answer).toBe(3);
    expect(result.mcq + result.short_answer).toBe(5);
  });

  it("english_literature count=5 → 2 MCQ + 3 short_answer (mcq is primary)", () => {
    const result = calculateFormatCounts("english_literature", 5);
    expect(result.mcq).toBe(2);
    expect(result.short_answer).toBe(3);
    expect(result.mcq + result.short_answer).toBe(5);
  });

  it("count=0 returns { mcq: 0 }", () => {
    const result = calculateFormatCounts("physics", 0);
    expect(result.mcq).toBe(0);
  });

  it("negative count returns { mcq: 0 }", () => {
    const result = calculateFormatCounts("physics", -3);
    expect(result.mcq).toBe(0);
  });

  it("unknown subject count=5 → all MCQ", () => {
    const result = calculateFormatCounts("nonexistent", 5);
    expect(result.mcq).toBe(5);
  });
});
