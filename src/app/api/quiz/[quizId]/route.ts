import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * GET /api/quiz/[quizId]
 * Load a specific quiz with all its questions for review.
 */
export async function GET(
  _req: NextRequest,
  props: { params: Promise<{ quizId: string }> },
) {
  const params = await props.params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { quizId } = params;

  // Fetch quiz with subject info — RLS ensures user can only access own quizzes
  const { data: quiz, error: quizError } = await supabase
    .from("quizzes")
    .select(
      "id, user_id, subject_id, chapter, question_count, score, status, created_at, subjects(name_ar, name_en, icon)",
    )
    .eq("id", quizId)
    .single();

  if (quizError || !quiz) {
    return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  }

  if (quiz.user_id !== user.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  // Fetch questions
  const { data: questions, error: questionsError } = await supabase
    .from("quiz_questions")
    .select(
      "id, question_text, question_type, options, correct_answer, user_answer, explanation, max_score, earned_score, grading_feedback, order_num",
    )
    .eq("quiz_id", quizId)
    .order("order_num", { ascending: true });

  if (questionsError) {
    console.error(
      "[quiz/get] Failed to load questions:",
      questionsError.message,
    );
    return NextResponse.json(
      { error: "Failed to load quiz questions" },
      { status: 500 },
    );
  }

  return NextResponse.json({
    quiz,
    questions: questions ?? [],
  });
}
