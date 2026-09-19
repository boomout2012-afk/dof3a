import { after, NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/require-auth";
import { quizSubmitSchema } from "@/lib/validations/quiz";
import { createPaymentServiceClient } from "@/lib/payments/server";
import { gradeQuizClaim, type GradingClaim } from "@/lib/quiz-review-worker";

export const maxDuration = 60;
function pending(status = 202) {
  return NextResponse.json({ error: "grading_in_progress", retryable: true, status: "grading",
    message: "إجاباتك محفوظة والامتحان قيد التصحيح. تقدر تتابع النتيجة من السجل." },
  { status, headers: { "Retry-After": "5", "Cache-Control": "private, no-store" } });
}
function reviewRequired() {
  return NextResponse.json({ error: "grading_review_required", retryable: false,
    message: "إجاباتك محفوظة، لكن تعذّر إكمال التصحيح بعد عدة محاولات. تواصل مع الدعم؛ لا تحتاج لإعادة الامتحان." }, { status: 409 });
}

/** Save submission before responding; grading survives navigation and resumes from checkpoints. */
export async function POST(req: NextRequest) {
  const started = Date.now();
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const parsed = quizSubmitSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_answers" }, { status: 400 });
  const { quizId, answers } = parsed.data;
  try {
    const service = createPaymentServiceClient();
    const { data: claim, error } = await service.rpc("begin_quiz_grading", {
      p_user_id: auth.user.id, p_quiz_id: quizId, p_answers: answers ?? null,
    });
    if (error || !claim) throw new Error("Could not acquire grading lease");
    if (claim.state === "completed") return NextResponse.json(claim.result);
    if (claim.state === "in_progress") return pending();
    if (claim.state === "review_required") return reviewRequired();
    if (claim.state === "not_found") return NextResponse.json({ error: "quiz_not_found" }, { status: 404 });
    if (claim.state === "regenerate") return NextResponse.json({ error: "quiz_regeneration_required", message: "هذا الاختبار قديم ولا يدعم التصحيح التلقائي. تواصل مع الدعم." }, { status: 409 });
    if (claim.state === "answers_changed") return NextResponse.json({ error: "answers_already_submitted", message: "تم حفظ إجاباتك الأولى. افتح الامتحان من السجل لمتابعة التصحيح." }, { status: 409 });
    if (claim.state === "invalid_answers") return NextResponse.json({ error: "invalid_answers" }, { status: 400 });
    if (claim.state !== "acquired" || !Array.isArray(claim.questions) || typeof claim.token !== "string") throw new Error("Invalid grading lease");
    const work = () => gradeQuizClaim(service, auth.user.id, quizId, claim as GradingClaim, started);
    if (req.headers.get("Prefer") === "respond-async") {
      // Navigation cannot cancel accepted work. The worker owns its deadline.
      after(async () => { await work(); });
      return pending();
    }
    // Compatibility for older deployed clients.
    const outcome = await work();
    if (outcome.state === "completed") return NextResponse.json(outcome.result);
    if (outcome.state === "review_required") return reviewRequired();
    return pending();
  } catch (error) {
    console.error("[quiz/submit] unavailable", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "grading_unavailable", retryable: true,
      message: "تعذّر تأكيد التسليم الآن. أعد المحاولة بنفس الإجابات." }, { status: 503, headers: { "Retry-After": "5" } });
  }
}
