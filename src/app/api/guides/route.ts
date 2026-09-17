import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * GET /api/guides
 * List the authenticated user's saved study guides, most recent first.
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

  let query = supabase
    .from("study_guides")
    .select(
      "id, subject_id, chapter, title, created_at, subjects(name_ar, name_en, icon)",
    )
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (subjectId) {
    query = query.eq("subject_id", subjectId);
  }

  const { data: guides, error } = await query;

  if (error) {
    console.error("[guides] Failed to list guides:", error.message);
    return NextResponse.json(
      { error: "Failed to load study guides" },
      { status: 500 },
    );
  }

  return NextResponse.json({ guides: guides ?? [] });
}
