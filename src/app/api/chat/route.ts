import { NextRequest } from "next/server";
import { ragChatStream } from "@/lib/rag/chain";
import { requireAuth } from "@/lib/auth/require-auth";
import { chatRequestSchema } from "@/lib/validations/chat";
import { checkUsage, usageUnavailableResponse } from "@/lib/usage";

export const maxDuration = 60;
import { resolveSubjectId } from "@/lib/subjects";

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
      JSON.stringify({ error: "Invalid input", details: parsed.error.flatten().fieldErrors }),
      { status: 400 }
    );
  }
  const { message, subjectId, chatHistory, sessionId } = parsed.data;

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
      { status: 429, headers: { "Content-Type": "application/json" } }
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
      console.error("[chat] Failed to auto-create session:", createError.message);
      // Continue without persistence — don't break the chat experience
    } else {
      activeSessionId = newSession.id;
    }
  }

  try {
    const { stream, sources } = await ragChatStream(
      message,
      subjectId ?? undefined,
      chatHistory
    );

    const encoder = new TextEncoder();

    // We accumulate the full response text so we can persist it after streaming
    let fullResponseText = "";

    const readableStream = new ReadableStream({
      async start(controller) {
        // Send session ID first so the client can track it
        if (activeSessionId) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ type: "session", sessionId: activeSessionId })}\n\n`
            )
          );
        }

        // Send sources
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "sources", sources })}\n\n`
          )
        );

        // Stream the AI response, accumulating text
        for await (const chunk of stream) {
          const text = chunk.text();
          if (text) {
            fullResponseText += text;
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({ type: "text", text })}\n\n`
              )
            );
          }
        }

        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: "done" })}\n\n`)
        );

        // --- Persist messages BEFORE closing the stream ---
        // On Vercel serverless, the function is killed after controller.close(),
        // so all DB writes must complete before we close.
        let persistSuccess = false;
        if (activeSessionId && fullResponseText) {
          try {
            // Insert user message
            const { error: userMsgError } = await supabase.from("chat_messages").insert({
              session_id: activeSessionId,
              role: "user",
              content: message,
              sources: [],
            });

            if (userMsgError) {
              console.error(
                `[chat] persist user-msg failed | user=${user.id} session=${activeSessionId} code=${userMsgError.code} msg=${userMsgError.message}`
              );
            }

            // Insert assistant response with sources
            const { error: assistantMsgError } = await supabase.from("chat_messages").insert({
              session_id: activeSessionId,
              role: "assistant",
              content: fullResponseText,
              sources: sources ?? [],
            });

            if (assistantMsgError) {
              console.error(
                `[chat] persist assistant-msg failed | user=${user.id} session=${activeSessionId} code=${assistantMsgError.code} msg=${assistantMsgError.message}`
              );
            }

            // Touch session updated_at
            const { error: sessionUpdateError } = await supabase
              .from("chat_sessions")
              .update({ updated_at: new Date().toISOString() })
              .eq("id", activeSessionId);

            if (sessionUpdateError) {
              console.warn(
                `[chat] session timestamp update failed | user=${user.id} session=${activeSessionId} code=${sessionUpdateError.code} msg=${sessionUpdateError.message}`
              );
            }

            persistSuccess = !userMsgError && !assistantMsgError;
          } catch (persistError) {
            const errMsg = persistError instanceof Error ? persistError.message : String(persistError);
            console.error(
              `[chat] persist threw | user=${user.id} session=${activeSessionId} error=${errMsg}`
            );
          }
        } else {
          // No persistence needed (empty response or no session) — treat as success
          persistSuccess = true;
        }

        // Notify client of persistence outcome before closing
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "persist", success: persistSuccess })}\n\n`
          )
        );

        controller.close();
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
      `[chat] stream error | user=${user.id} session=${activeSessionId ?? "none"} error=${errMsg}`
    );
    return new Response(
      JSON.stringify({ error: "Failed to generate response" }),
      { status: 500 }
    );
  }
}
