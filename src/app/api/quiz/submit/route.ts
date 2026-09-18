import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/require-auth";
import { quizSubmitSchema } from "@/lib/validations/quiz";
import { createPaymentServiceClient } from "@/lib/payments/server";
import { buildGradingPrompt } from "@/lib/rag/prompts";
import { getProvider } from "@/lib/ai";
import { parseGradingResponse } from "@/lib/quiz-grading";
import type { QuestionType } from "@/lib/quiz-types";
import { getSubjectsFromDB } from "@/lib/subjects";
import { SUBJECTS } from "@/lib/constants";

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

function retryResponse(error = "grading_unavailable", status = 503, retryAfter = 15) {
  return NextResponse.json({ error, retryable: true, message: "لم يكتمل التصحيح بعد. إجاباتك محفوظة؛ حاول مرة أخرى بعد قليل." },
    { status, headers: { "Retry-After": String(retryAfter) } });
}

/** A metered generation includes grading once; retries reuse server-owned checkpoints. */
export async function POST(req: NextRequest) {
  const started = Date.now();
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const parsed = quizSubmitSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || parsed.data.answers.length > 20 || parsed.data.answers.some((a) => a.answer.length > 10000)) {
    return NextResponse.json({ error: "invalid_answers" }, { status: 400 });
  }
  const { quizId, answers } = parsed.data;
  const userId = auth.user.id;
  let token: string | null = null;
  let service: ReturnType<typeof createPaymentServiceClient> | undefined;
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
    let subjectSlug: string | undefined;
    if (claim.subjectId && claim.questions.some((q: QuestionRow) => q.earned_score === null && q.question_type !== "mcq" && q.user_answer.trim())) {
      const subject = (await getSubjectsFromDB()).find((row) => row.id === claim.subjectId);
      subjectSlug = SUBJECTS.find((row) => row.nameEn.toLowerCase() === subject?.nameEn.toLowerCase())?.id;
    }
    for (const q of claim.questions as QuestionRow[]) {
      req.signal.throwIfAborted();
      if (q.earned_score !== null) continue;
      if (Date.now() - started > 35000) {
        await service.rpc("release_quiz_grading", { p_user_id: userId, p_quiz_id: quizId, p_token: token });
        return retryResponse("grading_in_progress", 202, 1);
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
          studentAnswer: q.user_answer, explanation: q.explanation ?? "", maxScore: q.max_score, subjectSlug });
        const controller = new AbortController();
        // Abort the actual provider request, then await its termination before releasing
        // the lease. Reserve 15 seconds of the 60-second route for checkpoints/cleanup.
        const timeout = setTimeout(() => controller.abort(new Error("Grading deadline reached")), Math.max(1, 45000 - (Date.now() - started)));
        const abort = () => controller.abort(req.signal.reason);
        req.signal.addEventListener("abort", abort, { once: true });
        if (req.signal.aborted) abort();
        try {
          const response = await getProvider().generateText(prompt, undefined, { signal: controller.signal });
          controller.signal.throwIfAborted();
          const result = parseGradingResponse(response, q.max_score);
          score = result.score;
          feedback = result.feedback;
        } finally {
          clearTimeout(timeout);
          req.signal.removeEventListener("abort", abort);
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
    // The awaited provider call has settled, including on abort. Saved scores survive
    // retries and a new worker can resume immediately without waiting for lease expiry.
    if (service && token) {
      await service.rpc("release_quiz_grading", { p_user_id: userId, p_quiz_id: quizId, p_token: token }).then(() => undefined, () => undefined);
    }
    return retryResponse();
  }
}
