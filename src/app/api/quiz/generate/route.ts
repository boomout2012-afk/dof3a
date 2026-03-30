import { NextRequest, NextResponse } from "next/server";
import { retrieveRelevantChunks } from "@/lib/rag/retriever";
import { buildQuizPrompt } from "@/lib/rag/prompts";
import { getProvider } from "@/lib/ai";
import { SUBJECTS } from "@/lib/constants";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { resolveSubjectId } from "@/lib/subjects";

export async function POST(req: NextRequest) {
  const { subjectId, chapter, count = 5 } = await req.json();

  if (!subjectId) {
    return NextResponse.json(
      { error: "Subject is required" },
      { status: 400 }
    );
  }

  // Auth check — unauthenticated users still get questions, just no DB persistence
  const supabase = createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  try {
    // Try to retrieve relevant content
    let contextTexts: string[] = [];
    try {
      const query = chapter || "ملخص شامل للمادة";
      const chunks = await retrieveRelevantChunks(query, subjectId, 8);
      contextTexts = chunks.map((c) => c.content);
    } catch {
      console.warn("No RAG content available for quiz generation");
    }

    // If no content from RAG, use subject name as context
    if (contextTexts.length === 0) {
      const subject = SUBJECTS.find((s) => s.id === subjectId);
      const subjectName = subject?.nameAr || subjectId;
      contextTexts = [
        `أنشئ أسئلة عن مادة ${subjectName} للشهادة السودانية (الصف الثالث ثانوي).${chapter ? ` الفصل: ${chapter}` : ""} استخدم معرفتك بالمنهج السوداني.`,
      ];
    }

    const prompt = buildQuizPrompt(contextTexts, count, subjectId);
    const response = await getProvider().generateText(prompt);

    // Parse JSON array from response — handle markdown fences
    let jsonStr = response;
    // Strip markdown code fences if present
    const fenceMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenceMatch) jsonStr = fenceMatch[1];
    
    const jsonMatch = jsonStr.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      throw new Error("Failed to parse quiz questions");
    }

    const raw = JSON.parse(jsonMatch[0]) as Array<Record<string, unknown>>;

    // Normalize field names — Gemini may use either camelCase or snake_case
    const questions = raw.map((q) => ({
      question: (q.question || q.question_text || "") as string,
      options: (q.options || {}) as Record<string, string>,
      correctAnswer: (q.correctAnswer || q.correct_answer || "A") as string,
      explanation: (q.explanation || null) as string | null,
      id: undefined as string | undefined,
    }));

    // Persist to DB if authenticated
    let quizId: string | undefined;
    if (user) {
      try {
        const resolvedSubjectId = await resolveSubjectId(subjectId);

        const { data: quiz, error: quizError } = await supabase
          .from("quizzes")
          .insert({
            user_id: user.id,
            subject_id: resolvedSubjectId,
            chapter: chapter || null,
            question_count: questions.length,
            status: "pending",
          })
          .select("id")
          .single();

        if (quizError) {
          console.error("[quiz/generate] Failed to create quiz row:", quizError.message);
        } else if (quiz) {
          quizId = quiz.id;

          // Insert questions and return their IDs
          const questionRows = questions.map((q, idx) => ({
            quiz_id: quizId!,
            question_text: q.question,
            options: q.options,
            correct_answer: q.correctAnswer,
            explanation: q.explanation || null,
            order_num: idx + 1,
          }));

          const { data: insertedQuestions, error: questionsError } = await supabase
            .from("quiz_questions")
            .insert(questionRows)
            .select("id, order_num");

          if (questionsError) {
            console.error("[quiz/generate] Failed to insert quiz questions:", questionsError.message);
          } else if (insertedQuestions) {
            // Attach DB IDs to the questions array by matching order
            const idByOrder = new Map(insertedQuestions.map((q) => [q.order_num, q.id]));
            questions.forEach((q, idx) => {
              (q as Record<string, unknown>).id = idByOrder.get(idx + 1);
            });
          }
        }
      } catch (err) {
        // Persistence failure should not break quiz generation
        console.error("[quiz/generate] DB persistence failed:", err);
      }
    }

    return NextResponse.json({ questions, quizId });
  } catch (error) {
    console.error("Quiz generation error:", error);
    return NextResponse.json(
      { error: "Failed to generate quiz" },
      { status: 500 }
    );
  }
}
