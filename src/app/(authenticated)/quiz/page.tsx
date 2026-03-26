"use client";

import { useState, useEffect, useCallback } from "react";
import { useProfile } from "@/contexts/UserProfileContext";
import MathMarkdown from "@/components/MathMarkdown";
import {
  ClipboardList,
  Loader2,
  Check,
  X,
  RotateCcw,
  History,
  PenLine,
  ChevronLeft,
  Trophy,
} from "lucide-react";
import Link from "next/link";

/* ---------- types ---------- */

/** Question shape from POST /api/quiz/generate (camelCase) */
interface GeneratedQuestion {
  id?: string; // DB ID, present when user is authenticated
  question: string;
  options: Record<string, string>;
  correctAnswer: string;
  explanation?: string;
}

/** Quiz history entry from GET /api/quiz/history */
interface QuizHistoryEntry {
  id: string;
  subject_id: string;
  chapter: string | null;
  question_count: number;
  score: number;
  status: string;
  created_at: string;
  subjects: { name_ar: string; name_en: string; icon: string } | null;
}

/* ---------- component ---------- */

type Tab = "quiz" | "history";

export default function QuizPage() {
  const { subjects } = useProfile();

  /* quiz state */
  const [selectedSubject, setSelectedSubject] = useState("");
  const [quizId, setQuizId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<GeneratedQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [expandedExplanation, setExpandedExplanation] = useState<number | null>(null);
  const [score, setScore] = useState<{ correct: number; total: number; percent: number } | null>(null);

  /* history state */
  const [tab, setTab] = useState<Tab>("quiz");
  const [history, setHistory] = useState<QuizHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  /* ---------- generate quiz ---------- */

  async function generateQuiz() {
    if (!selectedSubject) return;
    setLoading(true);
    setQuestions([]);
    setAnswers({});
    setSubmitted(false);
    setScore(null);
    setQuizId(null);

    try {
      const res = await fetch("/api/quiz/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subjectId: selectedSubject, count: 5 }),
      });
      if (!res.ok) throw new Error("generate failed");
      const data = await res.json();
      setQuestions(data.questions || []);
      setQuizId(data.quizId ?? null);
    } catch {
      alert("حدث خطأ في إنشاء الامتحان");
    } finally {
      setLoading(false);
    }
  }

  /* ---------- select answer ---------- */

  function selectAnswer(questionIndex: number, option: string) {
    if (submitted || submitting) return;
    setAnswers((prev) => ({ ...prev, [questionIndex]: option }));
  }

  /* ---------- submit quiz ---------- */

  async function submitQuiz() {
    if (submitting) return;
    setSubmitting(true);

    // If we have a quizId (authenticated + DB persisted), submit via API
    if (quizId) {
      try {
        const answerEntries = questions.map((q, idx) => ({
          questionId: q.id!, // DB ID from generate
          answer: answers[idx] || "",
        }));

        const res = await fetch("/api/quiz/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ quizId, answers: answerEntries }),
        });

        if (!res.ok) throw new Error("submit failed");
        const data = await res.json();

        setScore({
          correct: data.correctCount,
          total: data.totalQuestions,
          percent: data.score,
        });
        setSubmitted(true);
      } catch {
        // Fallback to client-side scoring on submit failure
        clientSideScore();
      }
    } else {
      // Client-side scoring for unauthenticated users
      clientSideScore();
    }

    setSubmitting(false);
  }

  function clientSideScore() {
    const correct = questions.reduce(
      (acc, q, i) => (answers[i] === q.correctAnswer ? acc + 1 : acc),
      0
    );
    setScore({
      correct,
      total: questions.length,
      percent: Math.round((correct / questions.length) * 100),
    });
    setSubmitted(true);
  }

  /* ---------- reset ---------- */

  function resetQuiz() {
    setQuestions([]);
    setAnswers({});
    setSubmitted(false);
    setScore(null);
    setQuizId(null);
    setExpandedExplanation(null);
  }

  /* ---------- load history ---------- */

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await fetch("/api/quiz/history");
      if (!res.ok) throw new Error("history fetch failed");
      const data = await res.json();
      setHistory(data.quizzes || []);
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "history") {
      loadHistory();
    }
  }, [tab, loadHistory]);

  /* ---------- helpers ---------- */

  const allAnswered = Object.keys(answers).length >= questions.length && questions.length > 0;

  function formatDate(iso: string) {
    const d = new Date(iso);
    return d.toLocaleDateString("ar-EG", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }

  function scoreColor(percent: number) {
    if (percent >= 70) return "text-teal-400";
    if (percent >= 50) return "text-sand-400";
    return "text-red-400";
  }

  function scoreBannerClass(percent: number) {
    if (percent >= 70) return "bg-teal-500/10 border-teal-500/30";
    if (percent >= 50) return "bg-sand-500/10 border-sand-500/30";
    return "bg-red-500/10 border-red-500/30";
  }

  /* ---------- render ---------- */

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full">
      {/* Page title */}
      <h1 className="font-display font-bold text-xl text-text-primary flex items-center gap-2 mb-6">
        <ClipboardList className="h-6 w-6 text-teal-400" />
        امتحان تجريبي
      </h1>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 p-1 bg-bg-card rounded-xl border border-border w-fit">
        <button
          onClick={() => setTab("quiz")}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2 ${
            tab === "quiz"
              ? "bg-sand-500/15 text-sand-400"
              : "text-text-secondary hover:text-text-primary"
          }`}
        >
          <PenLine className="h-4 w-4" />
          امتحان جديد
        </button>
        <button
          onClick={() => setTab("history")}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2 ${
            tab === "history"
              ? "bg-sand-500/15 text-sand-400"
              : "text-text-secondary hover:text-text-primary"
          }`}
        >
          <History className="h-4 w-4" />
          السجل
        </button>
      </div>

      {/* ===== QUIZ TAB ===== */}
      {tab === "quiz" && (
        <>
          {/* Subject Selection */}
          {questions.length === 0 && !loading && (
            <div className="glass rounded-2xl p-8 opacity-0 animate-fade-up">
              <h2 className="text-lg font-display font-bold text-text-primary mb-6">
                اختار المادة
              </h2>
              <div className="grid grid-cols-2 gap-3 mb-6">
                {subjects.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setSelectedSubject(s.id)}
                    className={`p-4 rounded-xl border-2 transition-all text-center ${
                      selectedSubject === s.id
                        ? "border-sand-500 bg-sand-500/5"
                        : "border-border bg-bg-card hover:border-border-light"
                    }`}
                  >
                    <span className="text-2xl block mb-1">{s.icon}</span>
                    <span className="text-sm font-medium text-text-primary">
                      {s.nameAr}
                    </span>
                  </button>
                ))}
              </div>
              <button
                onClick={generateQuiz}
                disabled={!selectedSubject}
                className="w-full py-3 bg-teal-500 text-bg rounded-xl hover:bg-teal-400 font-display font-bold transition-all disabled:opacity-30"
              >
                ابدأ الامتحان
              </button>
            </div>
          )}

          {/* Loading */}
          {loading && (
            <div className="text-center py-20">
              <Loader2 className="h-12 w-12 animate-spin text-sand-400 mx-auto mb-4" />
              <p className="text-text-secondary text-lg">جاري إنشاء الأسئلة...</p>
            </div>
          )}

          {/* Questions */}
          {questions.length > 0 && (
            <>
              {/* Score Banner */}
              {submitted && score && (
                <div
                  className={`rounded-2xl p-6 mb-6 text-center border-2 ${scoreBannerClass(score.percent)}`}
                >
                  <p className="text-3xl font-display font-bold text-text-primary mb-2">
                    {score.correct} / {score.total}
                  </p>
                  <p className="text-text-secondary">
                    {score.percent >= 70
                      ? "ممتاز! أحسنت 🎉"
                      : score.percent >= 50
                      ? "جيد، واصل المذاكرة 💪"
                      : "محتاج تراجع أكثر 📚"}
                  </p>
                  {quizId && (
                    <Link
                      href={`/quiz/${quizId}/results`}
                      className="inline-block mt-3 text-sm text-sand-400 hover:text-sand-300 underline"
                    >
                      عرض النتائج التفصيلية
                    </Link>
                  )}
                </div>
              )}

              {questions.map((q, qi) => {
                const questionText = q.question;
                const correctKey = q.correctAnswer;

                return (
                  <div key={qi} className="glass rounded-2xl p-6 mb-4">
                    <p className="font-bold text-text-primary mb-4">
                      <MathMarkdown
                        content={`${qi + 1}. ${questionText}`}
                        className="prose prose-sm max-w-none text-text-primary inline"
                      />
                    </p>
                    <div className="space-y-2">
                      {Object.entries(q.options).map(([key, value]) => {
                        const isSelected = answers[qi] === key;
                        const isCorrect = key === correctKey;
                        const showResult = submitted;

                        return (
                          <button
                            key={key}
                            onClick={() => selectAnswer(qi, key)}
                            className={`w-full text-right px-4 py-3 rounded-xl border-2 transition-all flex items-center gap-3 ${
                              showResult && isCorrect
                                ? "border-teal-500 bg-teal-500/10"
                                : showResult && isSelected && !isCorrect
                                ? "border-red-500 bg-red-500/10"
                                : isSelected
                                ? "border-sand-500 bg-sand-500/5"
                                : "border-border hover:border-border-light"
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
                            {showResult && isCorrect && (
                              <Check className="h-5 w-5 text-teal-400 shrink-0" />
                            )}
                            {showResult && isSelected && !isCorrect && (
                              <X className="h-5 w-5 text-red-400 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Explanation */}
                    {submitted && q.explanation && (
                      <button
                        onClick={() =>
                          setExpandedExplanation(expandedExplanation === qi ? null : qi)
                        }
                        className="mt-3 text-sm text-sand-400 hover:text-sand-300"
                      >
                        {expandedExplanation === qi ? "إخفاء الشرح" : "عرض الشرح"}
                      </button>
                    )}
                    {expandedExplanation === qi && q.explanation && (
                      <div className="mt-3 p-4 bg-sand-500/5 border border-sand-500/20 rounded-xl text-sm text-text-secondary">
                        <MathMarkdown content={q.explanation} />
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Actions */}
              <div className="flex gap-3">
                {!submitted ? (
                  <button
                    onClick={submitQuiz}
                    disabled={!allAnswered || submitting}
                    className="flex-1 py-3 bg-teal-500 text-bg rounded-xl hover:bg-teal-400 font-display font-bold transition-all disabled:opacity-30 flex items-center justify-center gap-2"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        جاري التسليم...
                      </>
                    ) : (
                      "تسليم الامتحان"
                    )}
                  </button>
                ) : (
                  <button
                    onClick={resetQuiz}
                    className="flex-1 py-3 bg-sand-500 text-bg rounded-xl hover:bg-sand-400 font-display font-bold transition-all flex items-center justify-center gap-2"
                  >
                    <RotateCcw className="h-5 w-5" />
                    امتحان جديد
                  </button>
                )}
              </div>
            </>
          )}
        </>
      )}

      {/* ===== HISTORY TAB ===== */}
      {tab === "history" && (
        <div>
          {historyLoading ? (
            <div className="text-center py-16">
              <Loader2 className="h-10 w-10 animate-spin text-sand-400 mx-auto mb-3" />
              <p className="text-text-secondary">جاري التحميل...</p>
            </div>
          ) : history.length === 0 ? (
            <div className="glass rounded-2xl p-8 text-center">
              <Trophy className="h-12 w-12 text-text-muted mx-auto mb-4" />
              <p className="text-text-secondary text-lg mb-2">لا توجد امتحانات سابقة</p>
              <p className="text-text-muted text-sm">
                ابدأ أول امتحان من تبويب &quot;امتحان جديد&quot;
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {history.map((quiz) => (
                <Link
                  key={quiz.id}
                  href={`/quiz/${quiz.id}/results`}
                  className="glass rounded-xl p-4 flex items-center gap-4 hover:bg-bg-raised/80 transition-colors group block"
                >
                  {/* Subject icon */}
                  <span className="text-2xl shrink-0">
                    {quiz.subjects?.icon || "📋"}
                  </span>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <p className="text-text-primary font-medium truncate">
                      {quiz.subjects?.name_ar || "مادة غير معروفة"}
                    </p>
                    <p className="text-text-muted text-sm">
                      {quiz.question_count} أسئلة · {formatDate(quiz.created_at)}
                    </p>
                  </div>

                  {/* Score */}
                  <div className="text-left shrink-0 flex items-center gap-2">
                    <span className={`text-lg font-bold ${scoreColor(quiz.score)}`}>
                      {quiz.score}%
                    </span>
                    <ChevronLeft className="h-5 w-5 text-text-muted group-hover:text-text-secondary transition-colors" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
