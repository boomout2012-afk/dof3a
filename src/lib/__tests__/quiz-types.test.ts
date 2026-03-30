import { describe, it, expect } from "vitest";
import {
  getFormatsForSubject,
  SUBJECT_FORMAT_MAP,
  type QuestionType,
} from "@/lib/quiz-types";

describe("SUBJECT_FORMAT_MAP", () => {
  const expectedSubjects = [
    "physics",
    "chemistry",
    "math",
    "biology",
    "arabic",
    "english",
    "islamic",
    "geography",
    "history",
    "accounting",
    "business",
  ];

  it("has entries for all 11 subjects", () => {
    for (const slug of expectedSubjects) {
      expect(SUBJECT_FORMAT_MAP[slug]).toBeDefined();
    }
    expect(Object.keys(SUBJECT_FORMAT_MAP)).toHaveLength(11);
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

  it("biology → [mcq, short_answer]", () => {
    expect(getFormatsForSubject("biology")).toEqual(["mcq", "short_answer"]);
  });

  it("unknown subject → [mcq] (safe default)", () => {
    expect(getFormatsForSubject("unknown")).toEqual(["mcq"]);
    expect(getFormatsForSubject("")).toEqual(["mcq"]);
    expect(getFormatsForSubject("nonexistent")).toEqual(["mcq"]);
  });

  it("chemistry → [calculation, mcq]", () => {
    expect(getFormatsForSubject("chemistry")).toEqual(["calculation", "mcq"]);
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

  it("history → [essay, short_answer]", () => {
    expect(getFormatsForSubject("history")).toEqual(["essay", "short_answer"]);
  });

  it("accounting → [calculation]", () => {
    expect(getFormatsForSubject("accounting")).toEqual(["calculation"]);
  });

  it("business → [essay, short_answer]", () => {
    expect(getFormatsForSubject("business")).toEqual(["essay", "short_answer"]);
  });
});
