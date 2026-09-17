import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/require-auth";
import { quizSubmitSchema } from "@/lib/validations/quiz";
import { createPaymentServiceClient } from "@/lib/payments/server";
import { buildGradingPrompt } from "@/lib/rag/prompts";
import { getProvider } from "@/lib/ai";
import { parseGradingResponse } from "@/lib/quiz-grading";
import type { QuestionType } from "@/lib/quiz-types";

export const maxDuration = 60;

interface QuestionRow {
  id: string;
  question_text: string;
  question_type: QuestionType;
  correct_answer: string;
  explanation: string | null;
  user_answer: string;
  max_score: number;
  earned_score: number | null;
}

function retryResponse(error = "grading_unavailable", status = 503) {
  return NextResponse.json({ error, retryable: true, message: "لم يكتمل التصحيح بعد. إجاباتك محفوظة؛ حاول مرة أخرى بعد قليل." },
    { status, headers: { "Retry-After": "15" } });
}

/** A metered generation includes grading once; retries reuse server-owned checkpoints. */
export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const parsed = quizSubmitSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || parsed.data.answers.length > 20 || parsed.data.answers.some((a) => a.answer.length > 10000)) {
    return NextResponse.json({ error: "invalid_answers" }, { status: 400 });
  }
  const { quizId, answers } = parsed.data;
  const userId = auth.user.id;
  let token: string | null = null;
  let timedOut = false;
  let service: ReturnType<typeof createPaymentServiceClient> | undefined;
  const started = Date.now();
  try {
    service = createPaymentServiceClient();
    const { data: claim, error: claimError } = await service.rpc("begin_quiz_grading", {
      p_user_id: userId, p_quiz_id: quizId, p_answers: answers,
    });
    if (claimError || !claim) throw new Error("Could not acquire grading lease");
    if (claim.state === "completed") return NextResponse.json(claim.result);
    if (claim.state === "in_progress") return retryResponse("grading_in_progress", 202);
    if (claim.state === "not_found") return NextResponse.json({ error: "quiz_not_found" }, { status: 404 });
    if (claim.state === "regenerate") return NextResponse.json({ error: "quiz_regeneration_required", message: "هذا الاختبار قديم. أنشئ اختباراً جديداً للمتابعة." }, { status: 409 });
    if (claim.state === "answers_changed") return NextResponse.json({ error: "answers_already_submitted", message: "تم حفظ إجاباتك الأولى. أعد المحاولة بنفس الإجابات." }, { status: 409 });
    if (claim.state === "invalid_answers") return NextResponse.json({ error: "invalid_answers" }, { status: 400 });
    if (claim.state !== "acquired" || !Array.isArray(claim.questions) || typeof claim.token !== "string") throw new Error("Invalid grading lease");
    token = claim.token;
    for (const q of claim.questions as QuestionRow[]) {
      if (q.earned_score !== null) continue;
      if (Date.now() - started > 35000) {
        await service.rpc("release_quiz_grading", { p_user_id: userId, p_quiz_id: quizId, p_token: token });
        return retryResponse("grading_in_progress", 202);
      }
      let score = 0;
      let feedback: string | null = null;
      if (q.question_type === "mcq") {
        score = q.user_answer === q.correct_answer ? q.max_score : 0;
      } else if (!q.user_answer.trim()) {
        feedback = "لم يتم تقديم إجابة.";
      } else {
        const { data: ready, error: prepareError } = await service.rpc("prepare_quiz_question", {
          p_user_id: userId, p_quiz_id: quizId, p_token: token, p_question_id: q.id,
        });
        if (prepareError) throw new Error("Could not reserve grading attempt");
        if (!ready) {
          await service.rpc("release_quiz_grading", { p_user_id: userId, p_quiz_id: quizId, p_token: token });
          return NextResponse.json({ error: "grading_review_required", retryable: false, message: "تعذر تصحيح هذا الاختبار بعد عدة محاولات. تواصل مع الدعم." }, { status: 409 });
        }
        const prompt = buildGradingPrompt({ question: q.question_text, correctAnswer: q.correct_answer,
          studentAnswer: q.user_answer, explanation: q.explanation ?? "", maxScore: q.max_score });
        let timeout: ReturnType<typeof setTimeout> | undefined;
        try {
          const response = await Promise.race([
            getProvider().generateText(prompt),
            new Promise<never>((_, reject) => {
              timeout = setTimeout(() => { timedOut = true; reject(new Error("Grading timed out")); }, Math.max(1000, 45000 - (Date.now() - started)));
            }),
          ]);
          if (!response.trim()) throw new Error("Empty grading response");
          const result = parseGradingResponse(response, q.max_score);
          score = result.score;
          feedback = result.feedback;
        } finally {
          if (timeout) clearTimeout(timeout);
        }
      }
      const { error: saveError } = await service.rpc("save_quiz_question_score", {
        p_user_id: userId, p_quiz_id: quizId, p_token: token, p_question_id: q.id,
        p_score: score, p_feedback: feedback,
      });
      if (saveError) throw new Error("Could not checkpoint grading result");
    }
    const { data: result, error: finishError } = await service.rpc("finish_quiz_grading", {
      p_user_id: userId, p_quiz_id: quizId, p_token: token,
    });
    if (finishError || !result) throw new Error("Could not complete grading");
    return NextResponse.json(result);
  } catch (error) {
    console.error("[quiz/submit] grading interrupted", error instanceof Error ? error.message : "Unknown error");
    // An ambiguous provider timeout retains the lease until expiry. Completed question
    // checkpoints survive retries; an external request may have incurred a provider charge.
    if (service && token && !timedOut) {
      await service.rpc("release_quiz_grading", { p_user_id: userId, p_quiz_id: quizId, p_token: token }).then(() => undefined, () => undefined);
    }
    return retryResponse();
  }
}
