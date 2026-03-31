import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { buildGradingPrompt } from "@/lib/rag/prompts";

export const maxDuration = 60;
import { getProvider } from "@/lib/ai";
import { parseGradingResponse } from "@/lib/quiz-grading";
import type { QuestionType } from "@/lib/quiz-types";

interface GradeQuestionInput {
  questionId: string;
  questionText: string;
  questionType: QuestionType;
  correctAnswer: string;
  studentAnswer: string;
  explanation?: string;
  maxScore?: number;
}

interface GradeResult {
  questionId: string;
  score: number;
  maxScore: number;
  feedback: string;
}

/**
 * POST /api/quiz/grade
 * AI-grade non-MCQ quiz questions.
 * Body: { questions: GradeQuestionInput[], subjectSlug?: string }
 *
 * Grades each question independently — individual failures return score=0
 * with error feedback but don't break the batch.
 */
export async function POST(req: NextRequest) {
  const supabase = createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const { questions, subjectSlug } = body as {
    questions?: GradeQuestionInput[];
    subjectSlug?: string;
  };

  if (!questions || !Array.isArray(questions) || questions.length === 0) {
    return NextResponse.json(
      { error: "questions array is required and must not be empty" },
      { status: 400 }
    );
  }

  const results: GradeResult[] = [];
  const provider = getProvider();

  for (const q of questions) {
    // Skip questions with missing IDs
    if (!q.questionId) {
      console.warn("[quiz/grade] Skipping question with missing questionId");
      continue;
    }

    const maxScore = q.maxScore ?? 2;

    // Handle empty student answer
    if (!q.studentAnswer || q.studentAnswer.trim() === "") {
      results.push({
        questionId: q.questionId,
        score: 0,
        maxScore,
        feedback: "لم يتم تقديم إجابة.",
      });
      continue;
    }

    try {
      const startTime = Date.now();

      const prompt = buildGradingPrompt({
        question: q.questionText,
        correctAnswer: q.correctAnswer,
        studentAnswer: q.studentAnswer,
        explanation: q.explanation ?? "",
        subjectSlug,
        maxScore,
      });

      const response = await provider.generateText(prompt);
      const { score, feedback } = parseGradingResponse(response, maxScore);

      const elapsed = Date.now() - startTime;
      console.log(
        `[quiz/grade] Graded question ${q.questionId} in ${elapsed}ms — score: ${score}/${maxScore}`
      );

      results.push({ questionId: q.questionId, score, maxScore, feedback });
    } catch (err) {
      console.error(
        `[quiz/grade] Failed to grade question ${q.questionId}:`,
        err instanceof Error ? err.message : err
      );
      results.push({
        questionId: q.questionId,
        score: 0,
        maxScore,
        feedback: "فشل التصحيح الآلي — يرجى المحاولة لاحقاً.",
      });
    }
  }

  return NextResponse.json({ results });
}
