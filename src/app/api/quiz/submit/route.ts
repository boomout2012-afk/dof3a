import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/require-auth";
import { quizSubmitSchema } from "@/lib/validations/quiz";
import { buildGradingPrompt } from "@/lib/rag/prompts";
import { getProvider } from "@/lib/ai";
import { parseGradingResponse } from "@/lib/quiz-grading";
import type { QuestionType } from "@/lib/quiz-types";

export const maxDuration = 60;

interface AnswerEntry {
  questionId: string;
  answer: string;
}

interface QuestionRow {
  id: string;
  question_text: string;
  question_type: QuestionType;
  correct_answer: string;
  options: Record<string, string> | null;
  explanation: string | null;
  max_score: number;
}

/** Per-question scoring result, used internally and in the response */
interface QuestionScore {
  questionId: string;
  score: number;
  maxScore: number;
  feedback: string | null;
}

/**
 * POST /api/quiz/submit
 * Submit answers for a quiz: scores MCQ deterministically, AI-grades non-MCQ,
 * marks quiz completed, and updates progress.
 *
 * Body: { quizId: string, answers: [{questionId, answer}] }
 *
 * Backward compatible: all-MCQ quizzes score instantly with no AI calls.
 */
export async function POST(req: NextRequest) {
  // --- Auth enforcement (API-01) ---
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const { user, supabase } = auth;

  // --- Input validation (API-02) ---
  const body = await req.json().catch(() => null);
  const parsed = quizSubmitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid input", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }
  const { quizId, answers } = parsed.data;

  // Verify quiz belongs to user and is still pending
  const { data: quiz, error: quizError } = await supabase
    .from("quizzes")
    .select("id, user_id, subject_id, status, question_count")
    .eq("id", quizId)
    .single();

  if (quizError || !quiz) {
    return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  }

  if (quiz.user_id !== user.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  if (quiz.status === "completed") {
    return NextResponse.json(
      { error: "Quiz already submitted" },
      { status: 409 }
    );
  }

  // Fetch questions with question_type and max_score for scoring branches
  const { data: questions, error: questionsError } = await supabase
    .from("quiz_questions")
    .select("id, question_text, question_type, correct_answer, options, explanation, max_score")
    .eq("quiz_id", quizId);

  if (questionsError || !questions || questions.length === 0) {
    console.error("[quiz/submit] Failed to fetch questions:", questionsError?.message);
    return NextResponse.json(
      { error: "Failed to load quiz questions" },
      { status: 500 }
    );
  }

  const typedQuestions = questions as QuestionRow[];

  // Build answer lookup
  const answerMap = new Map<string, string>(answers.map((a) => [a.questionId, a.answer]));

  // Separate MCQ from non-MCQ questions
  const mcqQuestions = typedQuestions.filter((q) => q.question_type === "mcq");
  const nonMcqQuestions = typedQuestions.filter((q) => q.question_type !== "mcq");

  // Resolve subject slug for grading prompt context
  let subjectSlug: string | undefined;
  if (quiz.subject_id && nonMcqQuestions.length > 0) {
    const { data: subject } = await supabase
      .from("subjects")
      .select("id")
      .eq("id", quiz.subject_id)
      .single();
    subjectSlug = subject?.id;
  }

  // --- Score MCQ deterministically ---
  const questionScores: QuestionScore[] = [];

  for (const q of mcqQuestions) {
    const studentAnswer = answerMap.get(q.id);
    if (studentAnswer === undefined) continue;

    const isCorrect = studentAnswer === q.correct_answer;
    const maxScore = q.max_score ?? 1;

    questionScores.push({
      questionId: q.id,
      score: isCorrect ? maxScore : 0,
      maxScore,
      feedback: null,
    });

    // Update user_answer
    const { error: updateError } = await supabase
      .from("quiz_questions")
      .update({ user_answer: studentAnswer })
      .eq("id", q.id);

    if (updateError) {
      console.error(
        `[quiz/submit] Failed to update MCQ question ${q.id}:`,
        updateError.message
      );
    }
  }

  // --- AI-grade non-MCQ questions ---
  if (nonMcqQuestions.length > 0) {
    const provider = getProvider();

    for (const q of nonMcqQuestions) {
      const studentAnswer = answerMap.get(q.id);
      if (studentAnswer === undefined) continue;

      const maxScore = q.max_score ?? 2;
      let score = 0;
      let feedback: string | null = null;

      // Handle empty student answer without AI call
      if (!studentAnswer.trim()) {
        feedback = "لم يتم تقديم إجابة.";
      } else {
        try {
          const startTime = Date.now();

          const prompt = buildGradingPrompt({
            question: q.question_text,
            correctAnswer: q.correct_answer,
            studentAnswer,
            explanation: q.explanation ?? "",
            subjectSlug,
            maxScore,
          });

          const response = await provider.generateText(prompt);
          const parsed = parseGradingResponse(response, maxScore);
          score = parsed.score;
          feedback = parsed.feedback;

          const elapsed = Date.now() - startTime;
          console.log(
            `[quiz/submit] AI graded question ${q.id} in ${elapsed}ms — score: ${score}/${maxScore}`
          );
        } catch (err) {
          console.error(
            `[quiz/submit] Failed to AI-grade question ${q.id}:`,
            err instanceof Error ? err.message : err
          );
          feedback = "فشل التصحيح الآلي — يرجى المحاولة لاحقاً.";
          score = 0;
        }
      }

      questionScores.push({
        questionId: q.id,
        score,
        maxScore,
        feedback,
      });

      // Update user_answer + grading_feedback
      const { error: updateError } = await supabase
        .from("quiz_questions")
        .update({
          user_answer: studentAnswer,
          grading_feedback: feedback,
        })
        .eq("id", q.id);

      if (updateError) {
        console.error(
          `[quiz/submit] Failed to update non-MCQ question ${q.id}:`,
          updateError.message
        );
      }
    }
  }

  // --- Compute weighted score ---
  const totalEarned = questionScores.reduce((sum, qs) => sum + qs.score, 0);
  const totalPossible = questionScores.reduce((sum, qs) => sum + qs.maxScore, 0);
  const scorePercent = totalPossible > 0
    ? Math.round((totalEarned / totalPossible) * 100)
    : 0;

  // Backward compat: correctCount for MCQ display
  const correctCount = mcqQuestions.filter((q) => {
    const qs = questionScores.find((s) => s.questionId === q.id);
    return qs && qs.score === qs.maxScore;
  }).length;

  // Mark quiz as completed with score
  const { error: quizUpdateError } = await supabase
    .from("quizzes")
    .update({ score: scorePercent, status: "completed" })
    .eq("id", quizId);

  if (quizUpdateError) {
    console.error("[quiz/submit] Failed to update quiz status:", quizUpdateError.message);
    return NextResponse.json(
      { error: "Failed to save quiz results" },
      { status: 500 }
    );
  }

  // Log activity and update subject progress
  if (quiz.subject_id) {
    try {
      const totalQuestions = typedQuestions.length;
      await supabase.from("activity_log").insert({
        user_id: user.id,
        activity_type: "quiz",
        subject_id: quiz.subject_id,
        title: `اختبار - ${scorePercent}%`,
        metadata: { quizId, score: scorePercent, correctCount, totalQuestions },
      });

      const { data: existing } = await supabase
        .from("subject_progress")
        .select("*")
        .eq("user_id", user.id)
        .eq("subject_id", quiz.subject_id)
        .single();

      if (existing) {
        const prevTotal = existing.total_quizzes || 0;
        const prevAvg = existing.avg_quiz_score || 0;
        const newAvg = ((prevAvg * prevTotal) + scorePercent) / (prevTotal + 1);

        await supabase
          .from("subject_progress")
          .update({
            total_quizzes: prevTotal + 1,
            avg_quiz_score: newAvg,
            last_activity_at: new Date().toISOString(),
          })
          .eq("id", existing.id);
      } else {
        await supabase.from("subject_progress").insert({
          user_id: user.id,
          subject_id: quiz.subject_id,
          total_quizzes: 1,
          avg_quiz_score: scorePercent,
        });
      }
    } catch (err) {
      // Progress tracking failure should not break the submit response
      console.error("[quiz/submit] Progress tracking failed:", err);
    }
  }

  // Fetch questions with answers for the response
  const { data: resultQuestions } = await supabase
    .from("quiz_questions")
    .select("id, question_text, question_type, options, correct_answer, user_answer, explanation, max_score, grading_feedback, order_num")
    .eq("quiz_id", quizId)
    .order("order_num", { ascending: true });

  // Attach per-question scoring to response
  const scoreMap = new Map(questionScores.map((qs) => [qs.questionId, qs]));
  const questionsWithScoring = (resultQuestions ?? []).map((rq) => {
    const qs = scoreMap.get(rq.id as string);
    return {
      ...rq,
      score: qs?.score ?? null,
      maxScore: qs?.maxScore ?? null,
      feedback: qs?.feedback ?? null,
    };
  });

  return NextResponse.json({
    quizId,
    score: scorePercent,
    correctCount,
    totalQuestions: typedQuestions.length,
    questions: questionsWithScoring,
  });
}
