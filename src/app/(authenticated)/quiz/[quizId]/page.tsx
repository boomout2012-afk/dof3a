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

export default function QuizReviewPage() {
  const params = useParams();
  const router = useRouter();
  const quizId = params.quizId as string;

  const [quiz, setQuiz] = useState<QuizData | null>(null);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedExplanation, setExpandedExplanation] = useState<number | null>(null);

  useEffect(() => {
    async function loadQuiz() {
      try {
        const res = await fetch(`/api/quiz/${quizId}`);
        if (!res.ok) {
          if (res.status === 404) setError("الامتحان غير موجود");
          else setError("حدث خطأ في تحميل الامتحان");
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

  if (loading) {
    return (
      <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full text-center py-20">
        <Loader2 className="h-12 w-12 animate-spin text-primary-400 mx-auto mb-4" />
        <p className="text-text-secondary text-lg">جاري تحميل الامتحان...</p>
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
            className="text-primary-400 hover:text-primary-300 text-sm underline"
          >
            العودة للامتحانات
          </button>
        </div>
      </div>
    );
  }

  // If quiz is completed, redirect to results
  if (quiz.status === "completed") {
    router.replace(`/quiz/${quizId}/results`);
    return null;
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
          <ClipboardList className="h-6 w-6 text-accent-400" />
          {quiz.subjects?.name_ar || "امتحان"}
          {quiz.chapter && (
            <span className="text-text-muted text-base font-normal">
              · {quiz.chapter}
            </span>
          )}
        </h1>
      </div>

      {/* Questions */}
      {questions.map((q, qi) => (
        <div key={q.id} className="glass rounded-2xl p-6 mb-4">
          <p className="font-bold text-text-primary mb-4">
            <MathMarkdown
              content={`${q.order_num}. ${q.question_text}`}
              className="prose prose-sm max-w-none text-text-primary inline"
            />
          </p>
          <div className="space-y-2">
            {Object.entries(q.options).map(([key, value]) => (
              <div
                key={key}
                className="w-full text-right px-4 py-3 rounded-xl border-2 border-border flex items-center gap-3"
              >
                <span className="font-bold text-text-muted min-w-[24px]">{key}</span>
                <span className="flex-1 text-text-primary">
                  <MathMarkdown
                    content={value}
                    className="prose prose-sm max-w-none text-text-primary inline"
                  />
                </span>
              </div>
            ))}
          </div>

          {/* Explanation (shown since quiz is not yet submitted / in pending state) */}
          {q.explanation && (
            <>
              <button
                onClick={() =>
                  setExpandedExplanation(expandedExplanation === qi ? null : qi)
                }
                className="mt-3 text-sm text-primary-400 hover:text-primary-300"
              >
                {expandedExplanation === qi ? "إخفاء الشرح" : "عرض الشرح"}
              </button>
              {expandedExplanation === qi && (
                <div className="mt-3 p-4 bg-primary-500/5 border border-primary-500/20 rounded-xl text-sm text-text-secondary">
                  <MathMarkdown content={q.explanation} />
                </div>
              )}
            </>
          )}
        </div>
      ))}
    </div>
  );
}
