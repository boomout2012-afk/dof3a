import { NextRequest, NextResponse } from "next/server";
import { retrieveRelevantChunks } from "@/lib/rag/retriever";
import { buildQuizPrompt } from "@/lib/rag/prompts";
import { getProvider } from "@/lib/ai";
import { SUBJECTS } from "@/lib/constants";

export const maxDuration = 60;
import { requireAuth } from "@/lib/auth/require-auth";
import { quizGenerateSchema } from "@/lib/validations/quiz";
import { checkUsage, usageUnavailableResponse } from "@/lib/usage";
import { createPaymentServiceClient } from "@/lib/payments/server";
import { randomUUID } from "node:crypto";
import { resolveSubjectId } from "@/lib/subjects";
import { calculateFormatCounts, type QuestionType } from "@/lib/quiz-types";
import { validateQuestions } from "@/lib/quiz-validator";

/** Default max_score by question type for non-MCQ questions. */
const DEFAULT_MAX_SCORE: Record<QuestionType, number> = {
  mcq: 1,
  short_answer: 2,
  essay: 5,
  calculation: 3,
};

export async function POST(req: NextRequest) {
  // --- Auth enforcement (API-01) ---
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const { user, supabase } = auth;

  // --- Input validation (API-02) ---
  const body = await req.json().catch(() => null);
  const parsed = quizGenerateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid input", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }
  const { subjectId, chapter, count } = parsed.data;

  let service: ReturnType<typeof createPaymentServiceClient>;
  try {
    service = createPaymentServiceClient();
  } catch {
    return usageUnavailableResponse();
  }

  // --- Usage limit check (USG-04) ---
  const quizId = randomUUID();
  const usage = await checkUsage(supabase, user.id, "quiz", quizId);
  if (usage.unavailable) return usageUnavailableResponse();
  if (!usage.allowed) {
    return NextResponse.json(
      {
        error: "daily_limit_reached",
        message: "وصلت للحد اليومي للاختبارات",
        remaining: 0,
        dailyLimit: usage.dailyLimit,
      },
      { status: 429 }
    );
  }

  try {
    // Determine per-type question counts for this subject (≥30% MCQ)
    // subjectId is the app slug (e.g. "physics", "arabic")
    const formatCounts = calculateFormatCounts(subjectId, count);

    // Try to retrieve relevant content
    let contextTexts: string[] = [];
    try {
      const query = chapter || "ملخص شامل للمادة";
      const chunks = await retrieveRelevantChunks(query, subjectId, 8);
      contextTexts = chunks.map((c) => c.content);
    } catch {
      console.warn("No RAG content available for quiz generation");
    }

    // If no content from RAG, use subject name as context
    if (contextTexts.length === 0) {
      const subject = SUBJECTS.find((s) => s.id === subjectId);
      // English subjects get English fallback context
      const isEnglishSubject = subjectId === "english" || subjectId === "english_literature";
      if (isEnglishSubject) {
        const subjectName = subject?.nameEn || subjectId;
        contextTexts = [
          `Create questions about ${subjectName} for the Sudan Certificate (Year 12).${chapter ? ` Chapter: ${chapter}` : ""} Use your knowledge of the Sudanese curriculum.`,
        ];
      } else {
        const subjectName = subject?.nameAr || subjectId;
        contextTexts = [
          `أنشئ أسئلة عن مادة ${subjectName} للشهادة السودانية (الصف الثالث ثانوي).${chapter ? ` الفصل: ${chapter}` : ""} استخدم معرفتك بالمنهج السوداني.`,
        ];
      }
    }

    const prompt = buildQuizPrompt(contextTexts, count, subjectId, formatCounts, chapter || undefined);
    const response = await getProvider().generateText(prompt);

    // Parse JSON array from response — handle markdown fences
    let jsonStr = response;
    // Strip markdown code fences if present
    const fenceMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenceMatch) jsonStr = fenceMatch[1];
    
    const jsonMatch = jsonStr.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      throw new Error("Failed to parse quiz questions");
    }

    const raw = JSON.parse(jsonMatch[0]) as Array<Record<string, unknown>>;

    // Normalize field names — Gemini may use either camelCase or snake_case
    // Each question now includes a `type` field; fallback to "mcq" if missing
    const questions = raw.map((q) => {
      const qType = ((q.type || "mcq") as string) as QuestionType;
      const isMCQ = qType === "mcq";

      return {
        type: qType,
        topic: (q.topic || undefined) as string | undefined,
        question: (q.question || q.question_text || "") as string,
        options: isMCQ
          ? ((q.options || {}) as Record<string, string>)
          : null,
        correctAnswer: isMCQ
          ? ((q.correctAnswer || q.correct_answer || "A") as string)
          : ((q.modelAnswer || q.model_answer || q.correctAnswer || q.correct_answer || "") as string),
        explanation: (q.explanation || null) as string | null,
        // Non-MCQ enrichments (passed through in API response for frontend)
        ...(qType === "calculation" && q.steps
          ? { steps: q.steps as string[] }
          : {}),
        ...(qType === "essay" && q.rubric
          ? { rubric: q.rubric as string[] }
          : {}),
        id: undefined as string | undefined,
      };
    });

    // Validate generated questions — reject orphan references, metadata, bad MCQ
    // Cast through GeneratedQuestion[] for the validator, then back to the route's
    // uniform normalized shape for DB persistence.
    const { valid: validQuestions, rejected } = validateQuestions(
      questions as unknown as import("@/lib/quiz-types").GeneratedQuestion[],
      subjectId
    );

    if (rejected.length > 0) {
      console.warn("[quiz/generate] Rejected questions:", {
        count: rejected.length,
        reasons: rejected.map((r) => r.reason),
      });
    }

    if (validQuestions.length === 0) {
      return NextResponse.json(
        { error: "All generated questions were rejected by quality filter" },
        { status: 500 }
      );
    }

    // Cast back to the normalized route shape for DB access
    const validNormalized = validQuestions.slice(0, count) as unknown as typeof questions;

    // Privileged writes are bound to the authenticated user's metered reservation.
    const resolvedSubjectId = await resolveSubjectId(subjectId);
    const { error: quizError } = await service.from("quizzes").insert({
      id: quizId,
      user_id: user.id,
      subject_id: resolvedSubjectId,
      chapter: chapter || null,
      question_count: validNormalized.length,
      status: "pending",
    });
    if (quizError) throw new Error("Failed to persist generated quiz");
    const questionRows = validNormalized.map((q, idx) => ({
      id: randomUUID(),
      quiz_id: quizId,
      question_text: q.question,
      question_type: q.type,
      options: q.options,
      correct_answer: q.correctAnswer,
      explanation: q.explanation || null,
      max_score: DEFAULT_MAX_SCORE[q.type],
      order_num: idx + 1,
    }));
    const { error: questionsError } = await service.from("quiz_questions").insert(questionRows);
    if (questionsError) {
      await service.from("quizzes").delete().eq("id", quizId).eq("user_id", user.id);
      throw new Error("Failed to persist generated questions");
    }
    validNormalized.forEach((q, idx) => { q.id = questionRows[idx].id; });
    return NextResponse.json({ questions: validNormalized, quizId, persistenceStatus: "saved" });
  } catch (error) {
    console.error("Quiz generation error:", error);
    return NextResponse.json(
      { error: "Failed to generate quiz" },
      { status: 500 }
    );
  }
}
