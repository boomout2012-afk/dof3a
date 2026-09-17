"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import QuestionRenderer from "@/components/quiz/QuestionRenderer";
import type { QuestionType } from "@/lib/quiz-types";
import { Loader2 } from "lucide-react";

interface QuizQuestion {
  id: string;
  question_text: string;
  question_type: QuestionType;
  options: Record<string, string> | null;
  correct_answer: string;
  user_answer: string | null;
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
    return () => { cancelled = true; };
  }, [quizId, router]);

  async function submit() {
    if (submitting) return;
    setSubmitting(true);
    setLocked(true);
    setError(null);
    try {
      const res = await fetch("/api/quiz/submit", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quizId, answers: questions.map((q) => ({ questionId: q.id, answer: answers[q.id] || "" })) }),
      });
      const data = await res.json();
      if (res.status === 202 || !res.ok) {
        setError(data.message || "لم يكتمل التصحيح. أعد المحاولة بعد قليل.");
        return;
      }
      router.replace(`/quiz/${quizId}/results`);
    } catch {
      setError("تعذر الاتصال. أعد المحاولة؛ لن يُخصم رصيد اختبار آخر.");
    } finally { setSubmitting(false); }
  }

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full">
      <Link href="/quiz" className="text-primary-400 underline">العودة للاختبارات</Link>
      <h1 className="font-display font-bold text-2xl my-6">{quiz?.subjects?.name_ar || "متابعة الاختبار"}</h1>
      {loading && <Loader2 aria-label="جاري التحميل" className="animate-spin mx-auto" />}
      {locked && <p className="text-text-secondary mb-4">إجاباتك محفوظة. يمكنك متابعة التصحيح دون خصم رصيد جديد.</p>}
      {error && <p role="status" className="p-4 rounded-xl border border-border mb-4">{error}</p>}
      {questions.map((q, index) => (
        <QuestionRenderer key={q.id} question={q.question_text} questionType={q.question_type}
          questionIndex={index} options={q.options ?? undefined} correctAnswer={q.correct_answer}
          answer={answers[q.id] || ""} submitted={false} disabled={locked || submitting}
          onAnswerChange={(value) => { if (!locked) setAnswers((previous) => ({ ...previous, [q.id]: value })); }} />
      ))}
      {quiz && <button onClick={submit} disabled={submitting} className="btn-gradient rounded-xl px-6 py-3 font-bold disabled:opacity-50">
        {submitting ? "جاري التصحيح..." : locked ? "متابعة التصحيح" : "تسليم الاختبار"}
      </button>}
    </div>
  );
}
