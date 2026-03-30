import { describe, it, expect } from "vitest";
import {
  getFormatsForSubject,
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
  it("physics → [calculation, short_answer]", () => {
    expect(getFormatsForSubject("physics")).toEqual([
      "calculation",
      "short_answer",
    ]);
  });

  it("arabic → [short_answer, essay]", () => {
    expect(getFormatsForSubject("arabic")).toEqual(["short_answer", "essay"]);
  });

  it("math → [calculation]", () => {
    expect(getFormatsForSubject("math")).toEqual(["calculation"]);
  });

  it("biology → [short_answer, mcq]", () => {
    expect(getFormatsForSubject("biology")).toEqual(["short_answer", "mcq"]);
  });

  it("unknown subject → [mcq] (safe default)", () => {
    expect(getFormatsForSubject("unknown")).toEqual(["mcq"]);
    expect(getFormatsForSubject("")).toEqual(["mcq"]);
    expect(getFormatsForSubject("nonexistent")).toEqual(["mcq"]);
  });

  it("chemistry → [calculation, short_answer]", () => {
    expect(getFormatsForSubject("chemistry")).toEqual(["calculation", "short_answer"]);
  });

  it("english → [short_answer, essay]", () => {
    expect(getFormatsForSubject("english")).toEqual(["short_answer", "essay"]);
  });

  it("islamic → [short_answer, essay]", () => {
    expect(getFormatsForSubject("islamic")).toEqual(["short_answer", "essay"]);
  });

  it("geography → [short_answer, essay]", () => {
    expect(getFormatsForSubject("geography")).toEqual([
      "short_answer",
      "essay",
    ]);
  });

  it("history → [short_answer, essay]", () => {
    expect(getFormatsForSubject("history")).toEqual(["short_answer", "essay"]);
  });

  it("computer_science → [short_answer, calculation]", () => {
    expect(getFormatsForSubject("computer_science")).toEqual([
      "short_answer",
      "calculation",
    ]);
  });

  it("engineering → [calculation, short_answer]", () => {
    expect(getFormatsForSubject("engineering")).toEqual([
      "calculation",
      "short_answer",
    ]);
  });

  it("family_science → [short_answer, essay]", () => {
    expect(getFormatsForSubject("family_science")).toEqual([
      "short_answer",
      "essay",
    ]);
  });

  it("math_basic → [calculation]", () => {
    expect(getFormatsForSubject("math_basic")).toEqual(["calculation"]);
  });

  it("islamic_studies → [short_answer, essay]", () => {
    expect(getFormatsForSubject("islamic_studies")).toEqual([
      "short_answer",
      "essay",
    ]);
  });

  it("french → [short_answer, essay]", () => {
    expect(getFormatsForSubject("french")).toEqual(["short_answer", "essay"]);
  });

  it("english_literature → [mcq, short_answer]", () => {
    expect(getFormatsForSubject("english_literature")).toEqual([
      "mcq",
      "short_answer",
    ]);
  });

  it("arts_design → [essay, short_answer]", () => {
    expect(getFormatsForSubject("arts_design")).toEqual([
      "essay",
      "short_answer",
    ]);
  });
});
