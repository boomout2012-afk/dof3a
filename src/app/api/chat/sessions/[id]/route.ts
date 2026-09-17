import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * GET /api/chat/sessions/[id]
 * Load all messages for a chat session (oldest first).
 * RLS ensures the user can only read their own sessions, but we also
 * verify ownership explicitly to return a clear 404 for mismatched IDs.
 */
export async function GET(
  _req: NextRequest,
  props: { params: Promise<{ id: string }> },
) {
  const params = await props.params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sessionId = params.id;

  // Verify session exists and belongs to user (RLS also enforces this)
  const { data: session, error: sessionError } = await supabase
    .from("chat_sessions")
    .select("id, title, subject_id, created_at, updated_at, subjects(name_en)")
    .eq("id", sessionId)
    .eq("user_id", user.id)
    .single();

  if (sessionError || !session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  // Fetch messages ordered by creation time
  const { data: messages, error: messagesError } = await supabase
    .from("chat_messages")
    .select("id, role, content, sources, created_at")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: true });

  if (messagesError) {
    console.error(
      "[chat/sessions/[id]] Failed to load messages:",
      messagesError.message,
    );
    return NextResponse.json(
      { error: "Failed to load messages" },
      { status: 500 },
    );
  }

  return NextResponse.json({
    session,
    messages: messages ?? [],
  });
}

/**
 * DELETE /api/chat/sessions/[id]
 * Delete a chat session. Cascade deletes its messages.
 * RLS enforces ownership — non-owners get 0 rows affected.
 */
export async function DELETE(
  _req: NextRequest,
  props: { params: Promise<{ id: string }> },
) {
  const params = await props.params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sessionId = params.id;

  const { error } = await supabase
    .from("chat_sessions")
    .delete()
    .eq("id", sessionId)
    .eq("user_id", user.id);

  if (error) {
    console.error(
      "[chat/sessions/[id]] Failed to delete session:",
      error.message,
    );
    return NextResponse.json(
      { error: "Failed to delete session" },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}
