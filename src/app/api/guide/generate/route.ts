import { NextRequest, NextResponse } from "next/server";
import { retrieveRelevantChunks } from "@/lib/rag/retriever";
import { buildStudyGuidePrompt } from "@/lib/rag/prompts";

export const maxDuration = 120;
import { getProvider } from "@/lib/ai";
import { SUBJECTS } from "@/lib/constants";
import { requireAuth } from "@/lib/auth/require-auth";
import { guideGenerateSchema } from "@/lib/validations/guide";
import { checkUsage, usageUnavailableResponse } from "@/lib/usage";
import { resolveSubjectId } from "@/lib/subjects";

export async function POST(req: NextRequest) {
  // --- Auth enforcement (API-01) ---
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const { user, supabase } = auth;

  // --- Input validation (API-02) ---
  const body = await req.json().catch(() => null);
  const parsed = guideGenerateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid input", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }
  const { subjectId, topic, chapter } = parsed.data;

  // --- Usage limit check (USG-04) ---
  const usage = await checkUsage(supabase, user.id, "guide");
  if (usage.unavailable) return usageUnavailableResponse();
  if (!usage.allowed) {
    return NextResponse.json(
      {
        error: "daily_limit_reached",
        message: "وصلت للحد اليومي للملخصات",
        remaining: 0,
        dailyLimit: usage.dailyLimit,
      },
      { status: 429 }
    );
  }

  try {
    let contextTexts: string[] = [];
    try {
      const chunks = await retrieveRelevantChunks(topic, subjectId, 8);
      contextTexts = chunks.map((c) => c.content);
    } catch {
      console.warn("No RAG content available for guide generation");
    }

    if (contextTexts.length === 0) {
      const subject = SUBJECTS.find((s) => s.id === subjectId);
      const isEnglishSubject = subjectId === "english" || subjectId === "english_literature";
      if (isEnglishSubject) {
        const subjectName = subject?.nameEn || subjectId;
        contextTexts = [
          `Create a study guide about "${topic}" for ${subjectName} in the Sudan Certificate (Year 12). Use your knowledge of the Sudanese curriculum.`,
        ];
      } else {
        const subjectName = subject?.nameAr || subjectId;
        contextTexts = [
          `أنشئ ملخصاً دراسياً عن "${topic}" في مادة ${subjectName} للشهادة السودانية (الصف الثالث ثانوي). استخدم معرفتك بالمنهج السوداني.`,
        ];
      }
    }

    const prompt = buildStudyGuidePrompt(contextTexts, topic, subjectId);
    const content = await getProvider().generateText(prompt, undefined, { signal: req.signal });
    if (!content.trim()) throw new Error("Guide generation returned empty content");

    // Persist to DB (user guaranteed by requireAuth)
    let guideId: string | undefined;
    let persistenceStatus: 'saved' | 'failed' = 'failed';
    {
      try {
        const resolvedSubjectId = await resolveSubjectId(subjectId);

        const { data: guide, error: guideError } = await supabase
          .from("study_guides")
          .insert({
            user_id: user.id,
            subject_id: resolvedSubjectId,
            chapter: chapter || null,
            title: topic,
            content,
          })
          .select("id")
          .single();

        if (guideError) {
          console.error("[guide/generate] Failed to save guide:", {
            userId: user.id,
            resolvedSubjectId,
            errorCode: guideError.code,
            errorMessage: guideError.message,
          });
        } else if (guide) {
          guideId = guide.id;
          persistenceStatus = 'saved';

          // Log activity and update progress
          try {
            await supabase.from("activity_log").insert({
              user_id: user.id,
              activity_type: "guide",
              subject_id: resolvedSubjectId,
              title: topic,
              metadata: { guideId },
            });

            if (resolvedSubjectId) {
              const { data: existing } = await supabase
                .from("subject_progress")
                .select("*")
                .eq("user_id", user.id)
                .eq("subject_id", resolvedSubjectId)
                .single();

              if (existing) {
                await supabase
                  .from("subject_progress")
                  .update({
                    total_guides: (existing.total_guides || 0) + 1,
                    last_activity_at: new Date().toISOString(),
                  })
                  .eq("id", existing.id);
              } else {
                await supabase.from("subject_progress").insert({
                  user_id: user.id,
                  subject_id: resolvedSubjectId,
                  total_guides: 1,
                });
              }
            }
          } catch (progressErr) {
            console.error("[guide/generate] Progress tracking failed:", {
              userId: user.id,
              resolvedSubjectId,
              error: progressErr instanceof Error ? progressErr.message : String(progressErr),
            });
          }
        }
      } catch (err) {
        // Persistence failure should not break guide generation
        console.error("[guide/generate] DB persistence failed:", {
          userId: user.id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return NextResponse.json({ content, topic, guideId, persistenceStatus });
  } catch (error) {
    console.error("Guide generation error:", error);
    return NextResponse.json(
      { error: "Failed to generate study guide" },
      { status: 500 }
    );
  }
}
