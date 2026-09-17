import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * GET /api/exams
 * Fetch exam papers from the database with optional filtering.
 * Query params:
 *   - year: filter by exam year (integer)
 *   - subjectId: filter by subject UUID
 *
 * Exam papers are public to authenticated users (enforced by RLS).
 * Returns { papers: ExamPaper[] } sorted by year desc, then title asc.
 */
export async function GET(req: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const yearParam = searchParams.get("year");
  const subjectId = searchParams.get("subjectId");

  let query = supabase
    .from("exam_papers")
    .select(
      "id, subject_id, year, title, file_url, solution_url, created_at, subjects(name_ar, name_en, icon)",
    )
    .order("year", { ascending: false })
    .order("title", { ascending: true });

  if (yearParam) {
    const year = parseInt(yearParam, 10);
    if (!Number.isNaN(year)) {
      query = query.eq("year", year);
    }
  }

  if (subjectId) {
    query = query.eq("subject_id", subjectId);
  }

  const { data: papers, error } = await query;

  if (error) {
    console.error("[api/exams] Failed to fetch exam papers:", error.message);
    return NextResponse.json(
      { error: "Failed to load exam papers" },
      { status: 500 },
    );
  }

  return NextResponse.json({ papers: papers ?? [] });
}
