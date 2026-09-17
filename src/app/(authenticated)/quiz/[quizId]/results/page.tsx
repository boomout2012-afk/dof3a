"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import QuestionResult from "@/components/quiz/QuestionResult";
import type { QuestionType } from "@/lib/quiz-types";
import {
  Loader2,
  ChevronLeft,
  RotateCcw,
  Trophy,
  ClipboardList,
} from "lucide-react";

/* ---------- types ---------- */

interface QuizQuestion {
  id: string;
  question_text: string;
  question_type: QuestionType;
  options: Record<string, string> | null;
  correct_answer: string;
  user_answer: string | null;
  explanation: string | null;
  max_score: number;
  earned_score: number | null;
  grading_feedback: string | null;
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
        <Loader2 className="h-12 w-12 animate-spin text-primary-400 mx-auto mb-4" />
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
            className="text-primary-400 hover:text-primary-300 text-sm underline"
          >
            العودة للامتحانات
          </button>
        </div>
      </div>
    );
  }

  // Compute score — weighted for mixed quizzes
  const hasNonMCQ = questions.some((q) => q.question_type !== "mcq");
  const scorePercent = quiz.score ?? 0;

  // Compute per-question scores for display
  const questionScores = questions.map((q) => {
    if (q.earned_score !== null && q.earned_score !== undefined) return { score: q.earned_score, maxScore: q.max_score };
    if (q.question_type === "mcq") {
      const maxScore = q.max_score ?? 1;
      return {
        score: q.user_answer === q.correct_answer ? maxScore : 0,
        maxScore,
      };
    }
    // Non-MCQ: extract score from grading_feedback using the same logic
    // The server stores the score in the grading_feedback text — parse it
    const maxScore = q.max_score ?? 2;
    if (!q.grading_feedback) return { score: 0, maxScore };
    // Try to extract score from feedback text (same patterns as parseGradingResponse)
    const patterns = [
      /الدرجة\s*:\s*(\d+(?:\.\d+)?)/,
      /الدرجة\s*=\s*(\d+(?:\.\d+)?)/,
      /Score\s*:\s*(\d+(?:\.\d+)?)/i,
      /\b(\d+(?:\.\d+)?)\s*\/\s*\d+/,
    ];
    for (const p of patterns) {
      const m = q.grading_feedback.match(p);
      if (m) {
        const raw = parseFloat(m[1]);
        return { score: Math.min(Math.max(0, raw), maxScore), maxScore };
      }
    }
    return { score: 0, maxScore };
  });

  const totalEarned = questionScores.reduce((s, qs) => s + qs.score, 0);
  const totalPossible = questionScores.reduce((s, qs) => s + qs.maxScore, 0);

  // For MCQ-only quizzes, show "correct count" style
  const mcqCorrectCount = questions.filter(
    (q) => q.question_type === "mcq" && q.user_answer === q.correct_answer
  ).length;

  function scoreBannerClass(percent: number) {
    if (percent >= 70) return "bg-accent-500/10 border-accent-500/30";
    if (percent >= 50) return "bg-primary-500/10 border-primary-500/30";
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
          <ClipboardList className="h-6 w-6 text-accent-400" />
          نتائج الامتحان
        </h1>
      </div>

      {/* Score Banner */}
      <div
        className={`rounded-2xl p-6 mb-6 text-center border-2 ${scoreBannerClass(scorePercent)}`}
      >
        <div className="flex items-center justify-center gap-3 mb-2">
          <Trophy className="h-8 w-8 text-primary-400" />
          <span className="text-4xl font-display font-bold text-text-primary">
            {scorePercent}%
          </span>
        </div>
        {hasNonMCQ ? (
          <p className="text-lg text-text-primary mb-1">
            {totalEarned} / {totalPossible} درجة
          </p>
        ) : (
          <p className="text-lg text-text-primary mb-1">
            {mcqCorrectCount} / {questions.length} إجابة صحيحة
          </p>
        )}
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
          className="mb-4 text-sm text-primary-400 hover:text-primary-300"
        >
          عرض جميع الشروحات
        </button>
      )}

      {/* Questions Review — using QuestionResult for all types */}
      {questions.map((q, qi) => (
        <QuestionResult
          key={q.id}
          question={q.question_text}
          questionType={q.question_type}
          orderNum={q.order_num}
          userAnswer={q.user_answer}
          correctAnswer={q.correct_answer}
          explanation={q.explanation}
          gradingFeedback={q.grading_feedback}
          score={questionScores[qi].score}
          maxScore={questionScores[qi].maxScore}
          options={q.options}
          explanationExpanded={expandedExplanations.has(qi)}
          onToggleExplanation={() => toggleExplanation(qi)}
        />
      ))}

      {/* Actions */}
      <div className="flex gap-3 mt-6 mb-8">
        <Link
          href="/quiz"
          className="flex-1 py-3 bg-primary-500 text-bg rounded-xl hover:bg-primary-400 font-display font-bold transition-all flex items-center justify-center gap-2"
        >
          <RotateCcw className="h-5 w-5" />
          امتحان جديد
        </Link>
        <Link
          href="/quiz"
          className="flex-1 py-3 border-2 border-border text-text-primary rounded-xl hover:bg-bg-card font-display font-bold transition-all flex items-center justify-center gap-2"
        >
          العودة للسجل
        </Link>
      </div>
    </div>
  );
}
