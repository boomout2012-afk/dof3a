"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import QuestionRenderer from "@/components/quiz/QuestionRenderer";
import type { QuestionType } from "@/lib/quiz-types";
import { Loader2 } from "lucide-react";
import { submitQuizUntilComplete } from "@/lib/quiz-submission";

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
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [locked, setLocked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submissionController = useRef<AbortController | null>(null);
  const [gradingProgress, setGradingProgress] = useState(false);
  useEffect(() => {
    setSubmitting(false);
    setGradingProgress(false);
    return () => {
      submissionController.current?.abort();
      submissionController.current = null;
    };
  }, [quizId]);

  useEffect(() => {
    let cancelled = false;
    async function loadQuiz() {
      try {
        const res = await fetch(`/api/quiz/${quizId}`);
        if (!res.ok) throw new Error("تعذر تحميل الاختبار.");
        const data = await res.json();
        if (cancelled) return;
        if (data.quiz.status === "completed") {
          router.replace(`/quiz/${quizId}/results`);
          return;
        }
        setQuiz(data.quiz);
        setError(null);
        setQuestions(data.questions);
        setAnswers(Object.fromEntries(data.questions.map((q: QuizQuestion) => [q.id, q.user_answer ?? ""])));
        setLocked(data.questions.some((q: QuizQuestion) => q.user_answer !== null));
      } catch {
        if (!cancelled) setError("تعذر تحميل الاختبار. حاول تحديث الصفحة.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadQuiz();
    const refresh = () => { void loadQuiz(); };
    window.addEventListener("quiz-review-updated", refresh);
    return () => { cancelled = true; window.removeEventListener("quiz-review-updated", refresh); };
  }, [quizId, router]);

  async function submit() {
    if (submissionController.current) return;
    const controller = new AbortController();
    submissionController.current = controller;
    setGradingProgress(false);
    setSubmitting(true);
    setLocked(true);
    setError(null);
    try {
      await submitQuizUntilComplete({ quizId, answers: questions.map((q) => ({ questionId: q.id, answer: answers[q.id] || "" })) },
        controller.signal, () => {
          setGradingProgress(true);
          window.dispatchEvent(new Event("quiz-submitted"));
        });
      if (controller.signal.aborted) return;
      router.replace(`/quiz/${quizId}/results`);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "تعذر الاتصال. أعد المحاولة؛ لن يُخصم رصيد اختبار آخر.");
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
          answer={answers[q.id] || ""} submitted={false} disabled={locked || submitting}
          onAnswerChange={(value) => { if (!locked) setAnswers((previous) => ({ ...previous, [q.id]: value })); }} />
      ))}
      {quiz && quiz.status !== "grading" && quiz.status !== "review_required" && <button onClick={submit} disabled={submitting} className="btn-gradient rounded-xl px-6 py-3 font-bold disabled:opacity-50">
        {submitting ? "جاري التصحيح..." : locked ? "متابعة التصحيح" : "تسليم الاختبار"}
      </button>}
    </div>
  );
}
