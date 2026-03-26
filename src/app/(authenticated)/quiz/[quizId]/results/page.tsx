"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import MathMarkdown from "@/components/MathMarkdown";
import {
  Loader2,
  Check,
  X,
  ChevronLeft,
  RotateCcw,
  Trophy,
  ClipboardList,
} from "lucide-react";

/* ---------- types ---------- */

interface QuizQuestion {
  id: string;
  question_text: string;
  options: Record<string, string>;
  correct_answer: string;
  user_answer: string | null;
  explanation: string | null;
  order_num: number;
}

interface QuizData {
  id: string;
  subject_id: string;
  chapter: string | null;
  question_count: number;
  score: number | null;
  status: string;
  created_at: string;
  subjects: { name_ar: string; name_en: string; icon: string } | null;
}

/* ---------- component ---------- */

export default function QuizResultsPage() {
  const params = useParams();
  const router = useRouter();
  const quizId = params.quizId as string;

  const [quiz, setQuiz] = useState<QuizData | null>(null);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedExplanations, setExpandedExplanations] = useState<Set<number>>(new Set());

  useEffect(() => {
    async function loadQuiz() {
      try {
        const res = await fetch(`/api/quiz/${quizId}`);
        if (!res.ok) {
          if (res.status === 404) setError("الامتحان غير موجود");
          else setError("حدث خطأ في تحميل النتائج");
          return;
        }
        const data = await res.json();
        setQuiz(data.quiz);
        setQuestions(data.questions);
      } catch {
        setError("حدث خطأ في الاتصال");
      } finally {
        setLoading(false);
      }
    }
    loadQuiz();
  }, [quizId]);

  function toggleExplanation(idx: number) {
    setExpandedExplanations((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  }

  function expandAllExplanations() {
    setExpandedExplanations(new Set(questions.map((_, i) => i)));
  }

  function formatDate(iso: string) {
    const d = new Date(iso);
    return d.toLocaleDateString("ar-EG", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  if (loading) {
    return (
      <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full text-center py-20">
        <Loader2 className="h-12 w-12 animate-spin text-sand-400 mx-auto mb-4" />
        <p className="text-text-secondary text-lg">جاري تحميل النتائج...</p>
      </div>
    );
  }

  if (error || !quiz) {
    return (
      <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full">
        <div className="glass rounded-2xl p-8 text-center">
          <p className="text-red-400 text-lg mb-4">{error || "الامتحان غير موجود"}</p>
          <button
            onClick={() => router.push("/quiz")}
            className="text-sand-400 hover:text-sand-300 text-sm underline"
          >
            العودة للامتحانات
          </button>
        </div>
      </div>
    );
  }

  const scorePercent = quiz.score ?? 0;
  const correctCount = questions.filter(
    (q) => q.user_answer === q.correct_answer
  ).length;

  function scoreBannerClass(percent: number) {
    if (percent >= 70) return "bg-teal-500/10 border-teal-500/30";
    if (percent >= 50) return "bg-sand-500/10 border-sand-500/30";
    return "bg-red-500/10 border-red-500/30";
  }

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <Link
          href="/quiz"
          className="p-2 rounded-lg hover:bg-bg-card transition-colors text-text-secondary"
        >
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <h1 className="font-display font-bold text-xl text-text-primary flex items-center gap-2">
          <ClipboardList className="h-6 w-6 text-teal-400" />
          نتائج الامتحان
        </h1>
      </div>

      {/* Score Banner */}
      <div
        className={`rounded-2xl p-6 mb-6 text-center border-2 ${scoreBannerClass(scorePercent)}`}
      >
        <div className="flex items-center justify-center gap-3 mb-2">
          <Trophy className="h-8 w-8 text-sand-400" />
          <span className="text-4xl font-display font-bold text-text-primary">
            {scorePercent}%
          </span>
        </div>
        <p className="text-lg text-text-primary mb-1">
          {correctCount} / {questions.length} إجابة صحيحة
        </p>
        <p className="text-text-secondary">
          {scorePercent >= 70
            ? "ممتاز! أحسنت 🎉"
            : scorePercent >= 50
            ? "جيد، واصل المذاكرة 💪"
            : "محتاج تراجع أكثر 📚"}
        </p>
        {quiz.subjects && (
          <p className="text-text-muted text-sm mt-2">
            {quiz.subjects.icon} {quiz.subjects.name_ar}
            {quiz.chapter && ` · ${quiz.chapter}`}
            {" · "}
            {formatDate(quiz.created_at)}
          </p>
        )}
      </div>

      {/* Show All Explanations button */}
      {questions.some((q) => q.explanation) && (
        <button
          onClick={expandAllExplanations}
          className="mb-4 text-sm text-sand-400 hover:text-sand-300"
        >
          عرض جميع الشروحات
        </button>
      )}

      {/* Questions Review */}
      {questions.map((q, qi) => {
        const isCorrect = q.user_answer === q.correct_answer;
        const wasAnswered = q.user_answer !== null;

        return (
          <div key={q.id} className="glass rounded-2xl p-6 mb-4">
            {/* Question header with result indicator */}
            <div className="flex items-start gap-3 mb-4">
              <div
                className={`mt-0.5 shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-sm font-bold ${
                  isCorrect
                    ? "bg-teal-500/20 text-teal-400"
                    : "bg-red-500/20 text-red-400"
                }`}
              >
                {isCorrect ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
              </div>
              <div className="flex-1 font-bold text-text-primary">
                <MathMarkdown
                  content={`${q.order_num}. ${q.question_text}`}
                  className="prose prose-sm max-w-none text-text-primary"
                />
              </div>
            </div>

            {/* Options */}
            <div className="space-y-2">
              {Object.entries(q.options).map(([key, value]) => {
                const isThisCorrect = key === q.correct_answer;
                const isUserChoice = key === q.user_answer;

                return (
                  <div
                    key={key}
                    className={`w-full text-right px-4 py-3 rounded-xl border-2 flex items-center gap-3 ${
                      isThisCorrect
                        ? "border-teal-500 bg-teal-500/10"
                        : isUserChoice && !isThisCorrect
                        ? "border-red-500 bg-red-500/10"
                        : "border-border"
                    }`}
                  >
                    <span className="font-bold text-text-muted min-w-[24px]">
                      {key}
                    </span>
                    <span className="flex-1 text-text-primary">
                      <MathMarkdown
                        content={value}
                        className="prose prose-sm max-w-none text-text-primary inline"
                      />
                    </span>
                    {isThisCorrect && (
                      <Check className="h-5 w-5 text-teal-400 shrink-0" />
                    )}
                    {isUserChoice && !isThisCorrect && (
                      <X className="h-5 w-5 text-red-400 shrink-0" />
                    )}
                  </div>
                );
              })}
            </div>

            {/* User did not answer */}
            {!wasAnswered && (
              <p className="mt-3 text-sm text-text-muted italic">لم يتم الإجابة</p>
            )}

            {/* Explanation */}
            {q.explanation && (
              <>
                <button
                  onClick={() => toggleExplanation(qi)}
                  className="mt-3 text-sm text-sand-400 hover:text-sand-300"
                >
                  {expandedExplanations.has(qi) ? "إخفاء الشرح" : "عرض الشرح"}
                </button>
                {expandedExplanations.has(qi) && (
                  <div className="mt-3 p-4 bg-sand-500/5 border border-sand-500/20 rounded-xl text-sm text-text-secondary">
                    <MathMarkdown content={q.explanation} />
                  </div>
                )}
              </>
            )}
          </div>
        );
      })}

      {/* Actions */}
      <div className="flex gap-3 mt-6 mb-8">
        <Link
          href="/quiz"
          className="flex-1 py-3 bg-sand-500 text-bg rounded-xl hover:bg-sand-400 font-display font-bold transition-all flex items-center justify-center gap-2"
        >
          <RotateCcw className="h-5 w-5" />
          امتحان جديد
        </Link>
        <Link
          href="/quiz"
          onClick={() => {
            // Set history tab via URL param — handled on quiz page
          }}
          className="flex-1 py-3 border-2 border-border text-text-primary rounded-xl hover:bg-bg-card font-display font-bold transition-all flex items-center justify-center gap-2"
        >
          العودة للسجل
        </Link>
      </div>
    </div>
  );
}
