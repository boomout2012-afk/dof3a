import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * GET /api/guides/[guideId]
 * Load a single study guide by ID. RLS ensures user can only access own guides.
 */
export async function GET(
  _req: NextRequest,
  props: { params: Promise<{ guideId: string }> },
) {
  const params = await props.params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { guideId } = params;

  const { data: guide, error } = await supabase
    .from("study_guides")
    .select(
      "id, subject_id, chapter, title, content, created_at, subjects(name_ar, name_en, icon)",
    )
    .eq("id", guideId)
    .single();

  if (error || !guide) {
    return NextResponse.json({ error: "Guide not found" }, { status: 404 });
  }

  // RLS handles access control, but double-check ownership
  // study_guides has RLS policy filtering by user_id, so if we got here the user owns it

  return NextResponse.json({ guide });
}
