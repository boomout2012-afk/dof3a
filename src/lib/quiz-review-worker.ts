import { createPaymentServiceClient } from "@/lib/payments/server";
import { buildGradingPrompt } from "@/lib/rag/prompts";
import { getProvider } from "@/lib/ai";
import { parseGradingResponse } from "@/lib/quiz-grading";
import type { QuestionType } from "@/lib/quiz-types";
import { getSubjectsFromDB } from "@/lib/subjects";
import { SUBJECTS } from "@/lib/constants";

interface QuestionRow {
  id: string; question_text: string; question_type: QuestionType;
  correct_answer: string; explanation: string | null; user_answer: string;
  max_score: number; earned_score: number | null;
}
export interface GradingClaim { token: string; subjectId?: string; questions: QuestionRow[] }
export type GradingOutcome = { state: "completed"; result: unknown } | { state: "pending" | "review_required" };

/** Bounded parallel work, durable per-question checkpoints, one database lease. */
export async function gradeQuizClaim(
  service: ReturnType<typeof createPaymentServiceClient>, userId: string,
  quizId: string, claim: GradingClaim, started: number,
): Promise<GradingOutcome> {
  const args = { p_user_id: userId, p_quiz_id: quizId, p_token: claim.token };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("Grading deadline reached")), Math.max(1, 45000 - (Date.now() - started)));
  let reviewRequired = false;
  let incomplete = false;
  let index = 0;
  let completed = false;
  try {
    let subjectSlug: string | undefined;
    if (claim.subjectId && claim.questions.some(q => q.earned_score === null && q.question_type !== "mcq" && q.user_answer.trim())) {
      const subject = (await getSubjectsFromDB()).find(row => row.id === claim.subjectId);
      subjectSlug = SUBJECTS.find(row => row.nameEn.toLowerCase() === subject?.nameEn.toLowerCase())?.id;
    }
    const remaining = claim.questions.filter(q => q.earned_score === null)
      .sort((a, b) => Number(a.question_type !== "mcq" && Boolean(a.user_answer.trim())) - Number(b.question_type !== "mcq" && Boolean(b.user_answer.trim())));
    async function worker() {
      while (index < remaining.length) {
        if (Date.now() - started > 35000 || controller.signal.aborted) { incomplete = true; return; }
        const q = remaining[index++];
        try {
          let score = 0;
          let feedback: string | null = null;
          if (q.question_type === "mcq") score = q.user_answer === q.correct_answer ? q.max_score : 0;
          else if (!q.user_answer.trim()) feedback = "لم يتم تقديم إجابة.";
          else {
            const { data: ready, error } = await service.rpc("prepare_quiz_question", { ...args, p_question_id: q.id });
            if (error) throw new Error("Could not reserve grading attempt");
            if (!ready) { reviewRequired = true; incomplete = true; continue; }
            controller.signal.throwIfAborted();
            const prompt = buildGradingPrompt({ question: q.question_text, correctAnswer: q.correct_answer,
              studentAnswer: q.user_answer, explanation: q.explanation ?? "", maxScore: q.max_score, subjectSlug });
            const response = await getProvider().generateText(prompt, undefined, { signal: controller.signal });
            controller.signal.throwIfAborted();
            ({ score, feedback } = parseGradingResponse(response, q.max_score));
          }
          const { error } = await service.rpc("save_quiz_question_score", { ...args, p_question_id: q.id, p_score: score, p_feedback: feedback });
          if (error) throw new Error("Could not checkpoint grading result");
        } catch (error) {
          incomplete = true;
          console.error("[quiz/review] question interrupted", error instanceof Error ? error.message : "Unknown error");
        }
      }
    }
    // Await every provider before releasing the lease; one failure cannot discard
    // another question's successful checkpoint. MCQs never use the AI provider.
    await Promise.all(Array.from({ length: Math.min(4, remaining.length) }, () => worker()));
    if (!incomplete) {
      const { data: result, error } = await service.rpc("finish_quiz_grading", args);
      if (error || !result) throw new Error("Could not complete grading");
      completed = true;
      console.info("[quiz/review] completed", { questions: claim.questions.length, elapsedMs: Date.now() - started });
      return { state: "completed", result };
    }
  } catch (error) {
    console.error("[quiz/review] interrupted", error instanceof Error ? error.message : "Unknown error");
  } finally {
    clearTimeout(timer);
    if (!completed) await service.rpc("release_quiz_grading", args).then(() => undefined, () => undefined);
  }
  return { state: reviewRequired ? "review_required" : "pending" };
}
