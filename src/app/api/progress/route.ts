import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { resolveSubjectId } from "@/lib/subjects";

export async function GET() {
  const supabase = createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Get activity log (last 20)
  const { data: activities } = await supabase
    .from("activity_log")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(20);

  // Get subject progress
  const { data: progress } = await supabase
    .from("subject_progress")
    .select("*, subjects(name_ar, name_en, icon)")
    .eq("user_id", user.id);

  // Get total stats
  const totalChats = progress?.reduce((a, p) => a + (p.total_chats || 0), 0) || 0;
  const totalQuizzes = progress?.reduce((a, p) => a + (p.total_quizzes || 0), 0) || 0;
  const totalGuides = progress?.reduce((a, p) => a + (p.total_guides || 0), 0) || 0;

  return NextResponse.json({
    activities: activities || [],
    progress: progress || [],
    stats: { totalChats, totalQuizzes, totalGuides },
  });
}

export async function POST(req: NextRequest) {
  const supabase = createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { activityType, subjectId, title, metadata } = await req.json();

  // Resolve slug → UUID if needed (e.g. "math" → actual UUID)
  const resolvedSubjectId = subjectId
    ? await resolveSubjectId(subjectId)
    : null;

  if (subjectId && !resolvedSubjectId) {
    return NextResponse.json(
      { error: `Unknown subject: "${subjectId}"` },
      { status: 400 }
    );
  }

  // Log activity
  await supabase.from("activity_log").insert({
    user_id: user.id,
    activity_type: activityType,
    subject_id: resolvedSubjectId,
    title,
    metadata: metadata || {},
  });

  // Update subject progress if subject provided
  if (resolvedSubjectId) {
    const { data: existing } = await supabase
      .from("subject_progress")
      .select("*")
      .eq("user_id", user.id)
      .eq("subject_id", resolvedSubjectId)
      .single();

    if (existing) {
      const updates: Record<string, unknown> = { last_activity_at: new Date().toISOString() };
      if (activityType === "chat") updates.total_chats = (existing.total_chats || 0) + 1;
      if (activityType === "quiz") updates.total_quizzes = (existing.total_quizzes || 0) + 1;
      if (activityType === "guide") updates.total_guides = (existing.total_guides || 0) + 1;
      if (activityType === "quiz" && metadata?.score !== undefined) {
        const prevTotal = (existing.total_quizzes || 0);
        const prevAvg = existing.avg_quiz_score || 0;
        updates.avg_quiz_score = ((prevAvg * prevTotal) + metadata.score) / (prevTotal + 1);
      }

      await supabase.from("subject_progress").update(updates).eq("id", existing.id);
    } else {
      await supabase.from("subject_progress").insert({
        user_id: user.id,
        subject_id: resolvedSubjectId,
        total_chats: activityType === "chat" ? 1 : 0,
        total_quizzes: activityType === "quiz" ? 1 : 0,
        total_guides: activityType === "guide" ? 1 : 0,
        avg_quiz_score: metadata?.score || 0,
      });
    }
  }

  return NextResponse.json({ ok: true });
}
