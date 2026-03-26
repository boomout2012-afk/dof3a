import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

interface AnswerEntry {
  questionId: string;
  answer: string;
}

/**
 * POST /api/quiz/submit
 * Submit answers for a quiz: scores it, marks it completed, updates progress.
 * Body: { quizId: string, answers: [{questionId, answer}] }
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
  const { quizId, answers } = body as {
    quizId?: string;
    answers?: AnswerEntry[];
  };

  if (!quizId || !answers || !Array.isArray(answers)) {
    return NextResponse.json(
      { error: "quizId and answers array are required" },
      { status: 400 }
    );
  }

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

  // Fetch all questions for this quiz
  const { data: questions, error: questionsError } = await supabase
    .from("quiz_questions")
    .select("id, correct_answer")
    .eq("quiz_id", quizId);

  if (questionsError || !questions || questions.length === 0) {
    console.error("[quiz/submit] Failed to fetch questions:", questionsError?.message);
    return NextResponse.json(
      { error: "Failed to load quiz questions" },
      { status: 500 }
    );
  }

  // Build lookup for correct answers
  const correctAnswerMap = new Map(
    questions.map((q) => [q.id as string, q.correct_answer as string])
  );

  // Score and update each question's user_answer
  let correctCount = 0;
  for (const entry of answers) {
    const correctAnswer = correctAnswerMap.get(entry.questionId);
    if (correctAnswer === undefined) continue; // skip unknown question IDs

    const isCorrect = entry.answer === correctAnswer;
    if (isCorrect) correctCount++;

    const { error: updateError } = await supabase
      .from("quiz_questions")
      .update({ user_answer: entry.answer })
      .eq("id", entry.questionId);

    if (updateError) {
      console.error(
        `[quiz/submit] Failed to update question ${entry.questionId}:`,
        updateError.message
      );
    }
  }

  const totalQuestions = questions.length;
  const scorePercent = Math.round((correctCount / totalQuestions) * 100);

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
      // Log activity
      await supabase.from("activity_log").insert({
        user_id: user.id,
        activity_type: "quiz",
        subject_id: quiz.subject_id,
        title: `اختبار - ${correctCount}/${totalQuestions}`,
        metadata: { quizId, score: scorePercent, correctCount, totalQuestions },
      });

      // Update subject_progress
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
    .select("id, question_text, options, correct_answer, user_answer, explanation, order_num")
    .eq("quiz_id", quizId)
    .order("order_num", { ascending: true });

  return NextResponse.json({
    quizId,
    score: scorePercent,
    correctCount,
    totalQuestions,
    questions: resultQuestions ?? [],
  });
}
