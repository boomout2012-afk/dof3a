"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import QuestionRenderer from "@/components/quiz/QuestionRenderer";
import type { QuestionType } from "@/lib/quiz-types";
import { Loader2 } from "lucide-react";
import { submitQuizUntilComplete } from "@/lib/quiz-submission";
import { reconcileQuizReviewDraft, type QuizReviewDraft } from "@/lib/quiz-review-draft";

interface QuizQuestion {
  id: string;
  question_text: string;
  question_type: QuestionType;
  options: Record<string, string> | null;
  correct_answer: string;
  user_answer: string | null;
  earned_score: number | null;
}
interface QuizData { id: string; status: string; subjects: { name_ar: string } | null }

/** Saved quiz recovery also resumes partially completed grading after a page refresh. */
export default function QuizReviewPage() {
  const { quizId } = useParams<{ quizId: string }>();
  const router = useRouter();
  const [quiz, setQuiz] = useState<QuizData | null>(null);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [draft, setDraft] = useState<QuizReviewDraft>({ answers: {}, locked: false });
  const { answers, locked } = draft;
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submissionController = useRef<AbortController | null>(null);
  const submissionRevision = useRef(0);
  const refreshQuiz = useRef<(() => Promise<void>) | null>(null);
  const [gradingProgress, setGradingProgress] = useState(false);
  useEffect(() => {
    setQuiz(null);
    setQuestions([]);
    setDraft({ answers: {}, locked: false });
    setAwaitingConfirmation(false);
    submissionRevision.current++;
    setLoading(true);
    setSubmitting(false);
    setGradingProgress(false);
    return () => {
      submissionController.current?.abort();
      submissionController.current = null;
    };
  }, [quizId]);

  useEffect(() => {
    let cancelled = false;
    let latestRequest = 0;
    async function loadQuiz() {
      const request = ++latestRequest;
      const revision = submissionRevision.current;
      try {
        const res = await fetch(`/api/quiz/${quizId}`, { signal: AbortSignal.timeout(15000) });
        if (!res.ok) throw new Error("تعذر تحميل الاختبار.");
        const data = await res.json();
        if (cancelled || request !== latestRequest || revision !== submissionRevision.current) return;
        if (data.quiz.status === "completed") {
          router.replace(`/quiz/${quizId}/results`);
          return;
        }
        setQuiz(data.quiz);
        setError(null);
        setQuestions(data.questions);
        setDraft(previous => reconcileQuizReviewDraft(previous, data.questions, data.quiz.status, revision, submissionRevision.current));
        setAwaitingConfirmation(false);
      } catch {
        if (!cancelled && request === latestRequest && revision === submissionRevision.current) setError("تعذر تحميل الاختبار. حاول تحديث الصفحة.");
      } finally {
        if (!cancelled && request === latestRequest) setLoading(false);
      }
    }
    refreshQuiz.current = loadQuiz;
    void loadQuiz();
    const refresh = () => { void loadQuiz(); };
    window.addEventListener("quiz-review-updated", refresh);
    return () => {
      cancelled = true;
      if (refreshQuiz.current === loadQuiz) refreshQuiz.current = null;
      window.removeEventListener("quiz-review-updated", refresh);
    };
  }, [quizId, router]);

  async function submit() {
    if (submissionController.current) return;
    const controller = new AbortController();
    submissionController.current = controller;
    submissionRevision.current++;
    let accepted = false;
    setGradingProgress(false);
    setSubmitting(true);
    setAwaitingConfirmation(true);
    setError(null);
    try {
      await submitQuizUntilComplete({ quizId, answers: questions.map((q) => ({ questionId: q.id, answer: answers[q.id] || "" })) },
        controller.signal, () => {
          if (!accepted) { accepted = true; submissionRevision.current++; }
          setDraft(previous => ({ ...previous, locked: true }));
          setAwaitingConfirmation(false);
          setGradingProgress(true);
          window.dispatchEvent(new Event("quiz-submitted"));
        });
      if (controller.signal.aborted) return;
      router.replace(`/quiz/${quizId}/results`);
    } catch (cause) {
      if (!controller.signal.aborted) {
        // An error may arrive before or after acceptance. Only a read begun now
        // can confirm whether editing is safe; earlier polls are obsolete.
        submissionRevision.current++;
        setAwaitingConfirmation(true);
        await refreshQuiz.current?.();
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "تعذر الاتصال. أعد المحاولة؛ لن يُخصم رصيد اختبار آخر.");
      }
    } finally {
      if (submissionController.current === controller) submissionController.current = null;
      if (!controller.signal.aborted) setSubmitting(false);
    }
  }

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full">
      <Link href="/quiz?tab=history" className="text-primary-400 underline">العودة لسجل الامتحانات</Link>
      <h1 className="font-display font-bold text-2xl my-6">{quiz?.subjects?.name_ar || "متابعة الاختبار"}</h1>
      {loading && <Loader2 aria-label="جاري التحميل" className="animate-spin mx-auto" />}
      {locked && <p className="text-text-secondary mb-4">إجاباتك محفوظة. لا تحتاج لإعادة الامتحان أو خصم رصيد جديد.</p>}
      {awaitingConfirmation && !locked && <p role="status" className="text-text-secondary mb-4">نحاول تأكيد حالة التسليم. إجاباتك ما زالت في هذه الصفحة؛ يمكنك إعادة المحاولة إذا تعذر الاتصال.</p>}
      {quiz?.status === "grading" && <div role="status" className="rounded-2xl border border-border bg-bg-card p-5 mb-4">
        <p className="font-bold text-primary-400 flex items-center gap-2"><Loader2 size={18} className="animate-spin" />قيد التصحيح</p>
        <p className="text-sm text-text-secondary mt-2">تم تصحيح {questions.filter(q => q.earned_score != null).length} من {questions.length} سؤالاً. تقدر تتنقل بين الصفحات وتتابع النتيجة من السجل.</p>
      </div>}
      {quiz?.status === "review_required" && <p role="alert" className="rounded-xl border border-border p-4 mb-4 text-red-400">تعذّر إكمال التصحيح بعد عدة محاولات. إجاباتك محفوظة؛ تواصل مع الدعم بدون إعادة الامتحان.</p>}
      {error && <p role="status" className="p-4 rounded-xl border border-border mb-4">{error}</p>}
      {submitting && gradingProgress && <p role="status" className="text-text-secondary mb-4">إجاباتك محفوظة والتصحيح مستمر. تقدر تتابع من السجل حتى لو غادرت الصفحة.</p>}
      {questions.map((q, index) => (
        <QuestionRenderer key={q.id} question={q.question_text} questionType={q.question_type}
          questionIndex={index} options={q.options ?? undefined} correctAnswer={q.correct_answer}
          answer={answers[q.id] || ""} submitted={false} disabled={locked || submitting || awaitingConfirmation}
          onAnswerChange={(value) => { if (!locked && !submitting && !awaitingConfirmation) setDraft(previous => ({ ...previous, answers: { ...previous.answers, [q.id]: value } })); }} />
      ))}
      {quiz && quiz.status !== "grading" && quiz.status !== "review_required" && <button onClick={submit} disabled={submitting} className="btn-gradient rounded-xl px-6 py-3 font-bold disabled:opacity-50">
        {submitting ? "جاري التصحيح..." : locked ? "متابعة التصحيح" : "تسليم الاختبار"}
      </button>}
    </div>
  );
}
