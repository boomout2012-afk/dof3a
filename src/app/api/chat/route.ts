import { NextRequest } from "next/server";
import { ragChatStream } from "@/lib/rag/chain";
import { requireAuth } from "@/lib/auth/require-auth";
import { chatRequestSchema } from "@/lib/validations/chat";
import { checkUsage, usageUnavailableResponse } from "@/lib/usage";

import { getSubjectsForPath } from "@/lib/constants";
import type { SubjectOption } from "@/lib/rag/query-planner";

export const maxDuration = 60;
import { resolveSubjectId } from "@/lib/subjects";

/** The subjects on the student's track, for detecting a question's subject. */
async function studentSubjectOptions(
  supabase: Awaited<ReturnType<typeof requireAuth>>["supabase"],
  userId: string,
): Promise<SubjectOption[] | undefined> {
  if (!supabase) return undefined;
  // Best effort: without the profile, detection chooses from all subjects.
  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("academic_path")
      .eq("id", userId)
      .maybeSingle();
    const path = error ? null : data?.academic_path;
    if (path !== "sciences" && path !== "arts") return undefined;
    return getSubjectsForPath(path).map((s) => ({ slug: s.id, nameAr: s.nameAr }));
  } catch {
    return undefined;
  }
}

export async function POST(req: NextRequest) {
  // --- Auth enforcement (API-01) ---
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const { user, supabase } = auth;

  // --- Input validation (API-02) ---
  const body = await req.json().catch(() => null);
  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return new Response(
      JSON.stringify({
        error: "Invalid input",
        details: parsed.error.flatten().fieldErrors,
      }),
      { status: 400 },
    );
  }
  const { message, subjectId, chatHistory, sessionId } = parsed.data;

  // Check ownership before spending the student's allowance or starting AI work.
  if (sessionId) {
    const { data: session, error } = await supabase
      .from("chat_sessions")
      .select("id")
      .eq("id", sessionId)
      .eq("user_id", user.id)
      .single();
    if (error || !session) {
      return Response.json({ error: "Session not found" }, { status: 404 });
    }
  }

  // --- Usage limit check (USG-04) ---
  const usage = await checkUsage(supabase, user.id, "chat");
  if (usage.unavailable) return usageUnavailableResponse();
  if (!usage.allowed) {
    return new Response(
      JSON.stringify({
        error: "daily_limit_reached",
        message: "وصلت للحد اليومي للمحادثات",
        remaining: 0,
        dailyLimit: usage.dailyLimit,
      }),
      { status: 429, headers: { "Content-Type": "application/json" } },
    );
  }

  // Resolve subject slug → UUID if provided
  let resolvedSubjectId: string | null = null;
  if (subjectId) {
    resolvedSubjectId = await resolveSubjectId(subjectId);
    // Don't fail on unknown subject — chat should still work without persistence
  }

  // Determine the session to persist into (only if authenticated)
  let activeSessionId: string | null = sessionId ?? null;

  if (!activeSessionId) {
    // Auto-create a session titled from the first 50 chars of the message
    const title = message.length > 50 ? message.slice(0, 50) + "…" : message;
    const { data: newSession, error: createError } = await supabase
      .from("chat_sessions")
      .insert({
        user_id: user.id,
        subject_id: resolvedSubjectId,
        title,
      })
      .select("id")
      .single();

    if (createError) {
      console.error(
        "[chat] Failed to auto-create session:",
        createError.message,
      );
      // Continue without persistence — don't break the chat experience
    } else {
      activeSessionId = newSession.id;
    }
  }

  try {
    const subjectOptions = subjectId ? undefined : await studentSubjectOptions(supabase, user.id);
    const { stream, sources } = await ragChatStream(
      message,
      subjectId ?? undefined,
      chatHistory,
      { subjectOptions },
    );

    const encoder = new TextEncoder();

    const readableStream = new ReadableStream({
      async start(controller) {
        const send = (event: Record<string, unknown>) =>
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
          );
        try {
          if (activeSessionId)
            send({ type: "session", sessionId: activeSessionId });
          send({ type: "sources", sources });
          let fullResponseText = "";
          for await (const chunk of stream) {
            const text = chunk.text();
            if (text) {
              fullResponseText += text;
              send({ type: "text", text });
            }
          }
          if (!fullResponseText.trim()) throw new Error("Empty AI response");

          let persistSuccess = false;
          if (activeSessionId) {
            // Save the pair atomically, with deterministic ordering on reload.
            const timestamp = Date.now();
            const { error } = await supabase.from("chat_messages").insert([
              {
                session_id: activeSessionId,
                role: "user",
                content: message,
                sources: [],
                created_at: new Date(timestamp).toISOString(),
              },
              {
                session_id: activeSessionId,
                role: "assistant",
                content: fullResponseText,
                sources: sources ?? [],
                created_at: new Date(timestamp + 1).toISOString(),
              },
            ]);
            persistSuccess = !error;
            if (!error) {
              await supabase
                .from("chat_sessions")
                .update({ updated_at: new Date(timestamp + 1).toISOString() })
                .eq("id", activeSessionId)
                .eq("user_id", user.id);
            }
          }
          // Finish writes before closing: serverless execution can stop at close.
          send({ type: "persist", success: persistSuccess });
          send({ type: "done" });
        } catch {
          send({ type: "error", message: "Failed to complete response" });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(readableStream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);
    console.error(
      `[chat] stream error | user=${user.id} session=${activeSessionId ?? "none"} error=${errMsg}`,
    );
    return new Response(
      JSON.stringify({ error: "Failed to generate response" }),
      { status: 500 },
    );
  }
}
