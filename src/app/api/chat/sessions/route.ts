import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { resolveSubjectId } from "@/lib/subjects";

/**
 * GET /api/chat/sessions
 * List the authenticated user's chat sessions, most recent first.
 * Joins subject info for display purposes.
 */
export async function GET() {
  const supabase = createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: sessions, error } = await supabase
    .from("chat_sessions")
    .select("id, title, created_at, updated_at, subject_id, subjects(name_ar, name_en, icon)")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false });

  if (error) {
    console.error("[chat/sessions] Failed to list sessions:", error.message);
    return NextResponse.json(
      { error: "Failed to load sessions" },
      { status: 500 }
    );
  }

  return NextResponse.json({ sessions: sessions ?? [] });
}

/**
 * POST /api/chat/sessions
 * Create a new chat session.
 * Body: { subjectId?: string, title?: string }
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
  const { subjectId, title } = body as {
    subjectId?: string;
    title?: string;
  };

  // Resolve slug → UUID if provided
  let resolvedSubjectId: string | null = null;
  if (subjectId) {
    resolvedSubjectId = await resolveSubjectId(subjectId);
    if (!resolvedSubjectId) {
      return NextResponse.json(
        { error: `Unknown subject: "${subjectId}"` },
        { status: 400 }
      );
    }
  }

  const { data: session, error } = await supabase
    .from("chat_sessions")
    .insert({
      user_id: user.id,
      subject_id: resolvedSubjectId,
      title: title || "محادثة جديدة",
    })
    .select("id, title, created_at, updated_at, subject_id")
    .single();

  if (error) {
    console.error("[chat/sessions] Failed to create session:", error.message);
    return NextResponse.json(
      { error: "Failed to create session" },
      { status: 500 }
    );
  }

  return NextResponse.json({ session }, { status: 201 });
}
