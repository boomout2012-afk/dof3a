// ---------------------------------------------------------------------------
// Subject Quality Integration Tests
// ---------------------------------------------------------------------------
// 17 subjects × 3 features (quiz, chat, guide) = 51 test cases.
// Calls library functions directly (not HTTP routes) to validate AI output.
//
// Run: npm run test:integration
// Expects: .env.local with GEMINI_API_KEY, NEXT_PUBLIC_SUPABASE_URL,
//           NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
// ---------------------------------------------------------------------------

import { describe, it, expect, beforeEach } from "vitest";
import {
  SUBJECT_SLUGS,
  CURRICULUM_QUERIES,
  GENDERED_PATTERNS,
  delay,
  retryWithBackoff,
  parseQuizJSON,
} from "./helpers";
import { retrieveRelevantChunks } from "@/lib/rag/retriever";
import { ragChat } from "@/lib/rag/chain";
import {
  buildQuizPrompt,
  buildStudyGuidePrompt,
  getPromptLanguage,
} from "@/lib/rag/prompts";
import { calculateFormatCounts } from "@/lib/quiz-types";
import type { QuestionType, GeneratedMCQ } from "@/lib/quiz-types";
import { validateQuestions } from "@/lib/quiz-validator";
import { getProvider } from "@/lib/ai";

// Arabic character regex for content language checks
const ARABIC_REGEX = /[\u0600-\u06FF]/;

// Rate-limit guard: 2s delay between each test
beforeEach(async () => {
  await delay(2000);
});

// ---------------------------------------------------------------------------
// Test matrix: 17 subjects × 3 features
// ---------------------------------------------------------------------------

describe.each(
  SUBJECT_SLUGS.map((slug) => ({ slug, query: CURRICULUM_QUERIES[slug] })),
)("Subject: $slug", ({ slug, query }) => {
  // -------------------------------------------------------------------------
  // Quiz Generation Quality
  // -------------------------------------------------------------------------
  it("generates valid quiz questions", async () => {
    const COUNT = 5;

    const result = await retryWithBackoff(async () => {
      // 1. Retrieve context chunks
      const chunks = await retrieveRelevantChunks(query, slug, 5);

      // 2. Calculate format distribution
      const formatCounts = calculateFormatCounts(slug, COUNT);

      // 3. Build prompt
      const prompt = buildQuizPrompt(
        chunks.map((c) => c.content),
        COUNT,
        slug,
        formatCounts,
      );

      // 4. Generate
      const response = await getProvider().generateText(prompt);

      // 5. Parse JSON
      const parsed = parseQuizJSON(response);

      // 6. Validate
      const { valid } = validateQuestions(parsed);

      return { valid, formatCounts };
    });

    const { valid, formatCounts } = result;

    // Assertions
    // At least some valid questions came through
    expect(valid.length).toBeGreaterThan(0);

    // MCQ threshold: at least floor(5 * 0.25) = 1 MCQ question
    const mcqQuestions = valid.filter((q) => q.type === "mcq");
    const mcqThreshold = Math.floor(COUNT * 0.25);
    expect(mcqQuestions.length).toBeGreaterThanOrEqual(mcqThreshold);

    // Every question has text and a correct answer field
    for (const q of valid) {
      expect(q.question).toBeTruthy();
      if (q.type === "mcq") {
        const mcq = q as GeneratedMCQ;
        expect(mcq.correctAnswer).toBeTruthy();
        // MCQ should have 4 non-empty options
        const optionKeys = Object.keys(mcq.options || {});
        expect(optionKeys.length).toBe(4);
        for (const key of optionKeys) {
          expect(mcq.options[key]).toBeTruthy();
        }
      } else {
        // Non-MCQ types use modelAnswer as their correct answer
        expect((q as { modelAnswer?: string }).modelAnswer).toBeTruthy();
      }
    }
  });

  // -------------------------------------------------------------------------
  // Chat (RAG) Response Quality
  // -------------------------------------------------------------------------
  it("returns a valid RAG chat response", async () => {
    const result = await retryWithBackoff(async () => {
      return ragChat(query, slug);
    });

    // Answer is non-empty
    expect(result.answer).toBeTruthy();
    expect(result.answer.length).toBeGreaterThan(0);

    // English subjects intentionally use English prompts.
    expect(
      (getPromptLanguage(slug) === "en" ? /[A-Za-z]/ : ARABIC_REGEX).test(
        result.answer,
      ),
    ).toBe(true);

    // Sources array exists (may be empty if no matching content for a subject)
    expect(Array.isArray(result.sources)).toBe(true);
  });

  // -------------------------------------------------------------------------
  // Study Guide Generation Quality
  // -------------------------------------------------------------------------
  it("generates a quality study guide", async () => {
    const topic = query; // Use the same curriculum question as the topic

    const guide = await retryWithBackoff(async () => {
      // 1. Retrieve context chunks
      const chunks = await retrieveRelevantChunks(topic, slug, 5);

      // 2. Build prompt
      const prompt = buildStudyGuidePrompt(
        chunks.map((c) => c.content),
        topic,
        slug,
      );

      // 3. Generate
      return getProvider().generateText(prompt);
    });

    // Response is substantial (>200 chars for a study guide)
    expect(guide.length).toBeGreaterThan(200);

    // Match the subject language rather than requiring Arabic for English guides.
    expect(
      (getPromptLanguage(slug) === "en" ? /[A-Za-z]/ : ARABIC_REGEX).test(
        guide,
      ),
    ).toBe(true);

    // Does NOT contain gendered patterns
    for (const pattern of GENDERED_PATTERNS) {
      expect(guide).not.toContain(pattern);
    }
  });
});
