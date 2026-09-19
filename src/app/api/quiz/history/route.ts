import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * GET /api/quiz/history
 * List saved exams, including submitted reviews and unfinished attempts.
 * Optional query param: ?subjectId=<uuid> to filter by subject.
 */
export async function GET(req: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const subjectId = searchParams.get("subjectId");
  const pendingOnly = searchParams.get("pending") === "true";

  let query = supabase
    .from("quizzes")
    .select(
      pendingOnly ? "id, status" : "id, subject_id, chapter, question_count, score, status, created_at, subjects(name_ar, name_en, icon)",
    )
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (pendingOnly) query = query.eq("status", "grading").limit(20);

  if (subjectId) {
    query = query.eq("subject_id", subjectId);
  }

  const { data: quizzes, error } = await query;

  if (error) {
    console.error("[quiz/history] Failed to list quizzes:", error.message);
    return NextResponse.json(
      { error: "Failed to load quiz history" },
      { status: 500 },
    );
  }

  return NextResponse.json({ quizzes: quizzes ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}
