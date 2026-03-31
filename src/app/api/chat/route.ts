import { NextRequest } from "next/server";
import { ragChatStream } from "@/lib/rag/chain";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const maxDuration = 60;
import { resolveSubjectId } from "@/lib/subjects";

export async function POST(req: NextRequest) {
  const { message, subjectId, chatHistory, sessionId } = await req.json();

  if (!message) {
    return new Response(JSON.stringify({ error: "Message is required" }), {
      status: 400,
    });
  }

  // --- Auth + session setup ---
  const supabase = createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Resolve subject slug → UUID if provided
  let resolvedSubjectId: string | null = null;
  if (subjectId) {
    resolvedSubjectId = await resolveSubjectId(subjectId);
    // Don't fail on unknown subject — chat should still work without persistence
  }

  // Determine the session to persist into (only if authenticated)
  let activeSessionId: string | null = sessionId ?? null;

  if (user && !activeSessionId) {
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
      subjectId,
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
        controller.close();

        // --- Persist messages after stream closes ---
        if (user && activeSessionId && fullResponseText) {
          try {
            // Insert user message
            await supabase.from("chat_messages").insert({
              session_id: activeSessionId,
              role: "user",
              content: message,
              sources: [],
            });

            // Insert assistant response with sources
            await supabase.from("chat_messages").insert({
              session_id: activeSessionId,
              role: "assistant",
              content: fullResponseText,
              sources: sources ?? [],
            });

            // Touch session updated_at
            await supabase
              .from("chat_sessions")
              .update({ updated_at: new Date().toISOString() })
              .eq("id", activeSessionId);
          } catch (persistError) {
            // Log but don't break — the user already received the response
            console.error(
              "[chat] Failed to persist messages for session",
              activeSessionId,
              ":",
              persistError
            );
          }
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
    console.error("Chat error:", error);
    return new Response(
      JSON.stringify({ error: "Failed to generate response" }),
      { status: 500 }
    );
  }
}
