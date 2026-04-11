import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/require-auth";
import { chatSessionCreateSchema } from "@/lib/validations/chat-sessions";
import { resolveSubjectId } from "@/lib/subjects";

/**
 * GET /api/chat/sessions
 * List the authenticated user's chat sessions, most recent first.
 * Joins subject info for display purposes.
 */
export async function GET() {
  // --- Auth enforcement ---
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const { user, supabase } = auth;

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
  // --- Auth enforcement ---
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const { user, supabase } = auth;

  // --- Input validation (API-02) ---
  const body = await req.json().catch(() => null);
  const parsed = chatSessionCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid input", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }
  const { subjectId, title } = parsed.data;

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
