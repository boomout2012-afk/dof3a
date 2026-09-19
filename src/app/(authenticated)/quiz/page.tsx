"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useProfile } from "@/contexts/UserProfileContext";
import MathMarkdown from "@/components/MathMarkdown";
import QuestionRenderer from "@/components/quiz/QuestionRenderer";
import QuestionResult from "@/components/quiz/QuestionResult";
import type { QuestionType } from "@/lib/quiz-types";
import { SUBJECT_CURRICULUM_MAP } from "@/lib/rag/prompts";
import {
  ClipboardList,
  Loader2,
  RotateCcw,
  History,
  PenLine,
  ChevronLeft,
  Trophy,
} from "lucide-react";
import Link from "next/link";
import { fireConfettiBurst } from "@/components/Confetti";
import UsageCredits from "@/components/dashboard/UsageCredits";
import PageHeading from "@/components/PageHeading";
import { submitQuizUntilComplete } from "@/lib/quiz-submission";

/* ---------- types ---------- */

/** Question shape from POST /api/quiz/generate (camelCase) */
interface GeneratedQuestion {
  id?: string; // DB ID, present when user is authenticated
  question: string;
  type: QuestionType;
  options: Record<string, string> | null;
  correctAnswer: string;
  explanation?: string;
}

/** Per-question result returned from the submit endpoint */
interface QuestionResultData {
  id: string;
  question_text: string;
  question_type: QuestionType;
  options: Record<string, string> | null;
  correct_answer: string;
  user_answer: string | null;
  explanation: string | null;
  max_score: number;
  grading_feedback: string | null;
  order_num: number;
  score: number | null;
  maxScore: number | null;
  feedback: string | null;
}

/** Quiz history entry from GET /api/quiz/history */
interface QuizHistoryEntry {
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

type Tab = "quiz" | "history";

export default function QuizPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { subjects } = useProfile();

  /* quiz state */
  const [selectedSubject, setSelectedSubject] = useState("");
  const [selectedTopic, setSelectedTopic] = useState<string>("");
  const [selectedCount, setSelectedCount] = useState<number>(5);
  const [quizId, setQuizId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<GeneratedQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submissionLocked, setSubmissionLocked] = useState(false);
  const submissionController = useRef<AbortController | null>(null);
  const [gradingProgress, setGradingProgress] = useState(false);
  useEffect(() => () => { submissionController.current?.abort(); }, []);
  const [loading, setLoading] = useState(false);
  const [expandedExplanation, setExpandedExplanation] = useState<number | null>(
    null,
  );
  const [score, setScore] = useState<{
    earned: number;
    total: number;
    percent: number;
  } | null>(null);
  /** Per-question result data from the submit endpoint */
  const [resultQuestions, setResultQuestions] = useState<QuestionResultData[]>(
    [],
  );
  const [error, setError] = useState<string | null>(null);

  /* history state */
  const [tab, setTab] = useState<Tab>("quiz");
  const [history, setHistory] = useState<QuizHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState(false);

  /* ---------- derived ---------- */

  const hasNonMCQ = questions.some((q) => q.type !== "mcq");

  /* ---------- generate quiz ---------- */

  async function generateQuiz() {
    if (!selectedSubject) return;
    setLoading(true);
    setError(null);
    setQuestions([]);
    setAnswers({});
    setSubmitted(false);
    setSubmissionLocked(false);
    setScore(null);
    setQuizId(null);
    setResultQuestions([]);
    setExpandedExplanation(null);

    try {
      const res = await fetch("/api/quiz/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectId: selectedSubject,
          chapter: selectedTopic || undefined,
          count: selectedCount,
        }),
      });
      if (res.status === 429) {
        const issue = await res.json();
        if (issue.error === "daily_limit_reached") {
          router.push("/limit-reached?feature=quiz");
          return;
        }
        throw new Error("طلبات متتالية كثيرة. انتظر شوية وحاول تاني.");
      }
      if (!res.ok) throw new Error("generate failed");
      const data = await res.json();
      // Normalize: ensure every question has a type, defaulting to 'mcq'
      const normalized = (data.questions || []).map(
        (q: Record<string, unknown>) => ({
          ...q,
          type: (q.type || "mcq") as QuestionType,
        }),
      );
      setQuestions(normalized);
      setQuizId(data.quizId ?? null);
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message !== "generate failed"
          ? cause.message
          : "حدث خطأ في إنشاء الامتحان. حاول مرة تانية.",
      );
    } finally {
      setLoading(false);
      window.dispatchEvent(new Event("usage-updated"));
    }
  }

  /* ---------- select/change answer ---------- */

  function handleAnswerChange(questionIndex: number, value: string) {
    if (submitted || submitting || submissionLocked) return;
    setAnswers((prev) => ({ ...prev, [questionIndex]: value }));
  }

  /* ---------- submit quiz ---------- */

  async function submitQuiz() {
    if (submissionController.current) return;
    if (!quizId) {
      setError("تعذّر حفظ الامتحان. أنشئ امتحاناً جديداً للمحاولة.");
      return;
    }
    setSubmitting(true);
    const controller = new AbortController();
    submissionController.current = controller;
    setGradingProgress(false);
    setSubmissionLocked(true);
    setError(null);
    try {
      const data = await submitQuizUntilComplete<QuestionResultData>({
          quizId,
          answers: questions.map((q, idx) => ({
            questionId: q.id,
            answer: answers[idx] || "",
          })),
        }, controller.signal, () => {
          setGradingProgress(true);
          window.dispatchEvent(new Event("quiz-submitted"));
        });
      if (controller.signal.aborted) return;
      setResultQuestions(data.questions || []);
      const totalEarned = (data.questions || []).reduce(
        (sum: number, q: QuestionResultData) => sum + (q.score ?? 0),
        0,
      );
      const totalPossible = (data.questions || []).reduce(
        (sum: number, q: QuestionResultData) =>
          sum + (q.maxScore ?? q.max_score ?? 1),
        0,
      );
      setScore({
        earned: totalEarned,
        total: totalPossible,
        percent: data.score,
      });
      setSubmitted(true);
      window.dispatchEvent(new Event("quiz-submitted"));
      window.dispatchEvent(new Event("quiz-review-updated"));
      fireConfettiBurst();
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "تعذّر الاتصال. أعد المحاولة؛ لن يُخصم رصيد إضافي للتصحيح.");
    } finally {
      if (submissionController.current === controller) submissionController.current = null;
      if (!controller.signal.aborted) setSubmitting(false);
    }
  }

  /* ---------- reset ---------- */

  function resetQuiz() {
    setQuestions([]);
    setAnswers({});
    setSubmitted(false);
    setSubmissionLocked(false);
    setScore(null);
    setQuizId(null);
    setExpandedExplanation(null);
    setResultQuestions([]);
    setSelectedTopic("");
    setSelectedCount(5);
  }

  /* ---------- load history ---------- */

  const loadHistory = useCallback(async (background = false) => {
    if (!background) setHistoryLoading(true);
    setHistoryError(false);
    try {
      const res = await fetch("/api/quiz/history");
      if (!res.ok) throw new Error("history fetch failed");
      const data = await res.json();
      setHistory(data.quizzes || []);
    } catch {
      setHistoryError(true);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "history") {
      loadHistory();
    }
  }, [tab, loadHistory]);

  useEffect(() => {
    if (searchParams.get("tab") === "history") setTab("history");
  }, [searchParams]);
  useEffect(() => {
    const refresh = () => { if (tab === "history") void loadHistory(true); };
    window.addEventListener("quiz-review-updated", refresh);
    return () => window.removeEventListener("quiz-review-updated", refresh);
  }, [tab, loadHistory]);

  /* ---------- helpers ---------- */

  const allAnswered =
    questions.length > 0 &&
    questions.every((q, idx) => {
      const ans = answers[idx];
      if (!ans) return false;
      // Non-MCQ needs non-empty trimmed text
      if (q.type !== "mcq") return ans.trim().length > 0;
      return true;
    });

  function formatDate(iso: string) {
    const d = new Date(iso);
    return d.toLocaleDateString("ar-EG", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }

  function scoreColor(percent: number) {
    if (percent >= 70) return "text-accent-400";
    if (percent >= 50) return "text-primary-400";
    return "text-red-400";
  }

  function scoreBannerClass(percent: number) {
    if (percent >= 70) return "bg-accent-500/10 border-accent-500/30";
    if (percent >= 50) return "bg-primary-500/10 border-primary-500/30";
    return "bg-red-500/10 border-red-500/30";
  }

  /* ---------- submit button text ---------- */

  const submitButtonText = submitting
    ? hasNonMCQ
      ? "جاري التصحيح..."
      : "جاري التسليم..."
    : "تسليم الامتحان";

  /* ---------- render ---------- */

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full">
      {/* Page title */}
      <PageHeading
        eyebrow="تدرّب بثقة"
        title="كل محاولة، خطوة لقدّام."
        description="اختار المادة والموضوع، وخلّينا نجهّز ليك امتحان يساعدك تعرف مستواك."
        tone="peach"
      />

      {/* Tabs */}
      <div className="flex gap-1 mb-6 p-1 bg-bg-card rounded-xl border border-border w-fit">
        <button
          onClick={() => setTab("quiz")}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2 ${
            tab === "quiz"
              ? "bg-primary-500/15 text-primary-400"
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
              ? "bg-primary-500/15 text-primary-400"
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
          {/* Usage credits */}
          <div className="mb-4">
            <UsageCredits filter="quiz" />
          </div>

          {/* Subject Selection + Topic + Length */}
          {questions.length === 0 && !loading && (
            <div className="glass rounded-2xl p-8 opacity-0 animate-fade-up">
              <h2 className="text-lg font-display font-bold text-text-primary mb-6">
                اختار المادة
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 mb-6">
                {subjects.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => {
                      setSelectedSubject(s.id);
                      setSelectedTopic("");
                      setSelectedCount(5);
                    }}
                    className={`p-4 rounded-xl border-2 transition-all text-center ${
                      selectedSubject === s.id
                        ? "border-primary-500 bg-primary-500/5"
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

              {/* Topic Picker — shown when subject is selected */}
              {selectedSubject && (
                <div className="mb-6">
                  <h3 className="text-sm font-display font-bold text-text-secondary mb-3">
                    اختار الموضوع
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => setSelectedTopic("")}
                      className={`px-3 py-2 rounded-lg text-sm font-medium transition-all border-2 ${
                        selectedTopic === ""
                          ? "border-primary-500 bg-primary-500/10 text-primary-400"
                          : "border-border bg-bg-card text-text-secondary hover:border-border-light"
                      }`}
                    >
                      كل المواضيع
                    </button>
                    {(
                      SUBJECT_CURRICULUM_MAP[selectedSubject]?.keyTopics || []
                    ).map((topic) => (
                      <button
                        key={topic}
                        onClick={() => setSelectedTopic(topic)}
                        className={`px-3 py-2 rounded-lg text-sm font-medium transition-all border-2 ${
                          selectedTopic === topic
                            ? "border-primary-500 bg-primary-500/10 text-primary-400"
                            : "border-border bg-bg-card text-text-secondary hover:border-border-light"
                        }`}
                      >
                        {topic}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Length Presets — shown when subject is selected */}
              {selectedSubject && (
                <div className="mb-6">
                  <h3 className="text-sm font-display font-bold text-text-secondary mb-3">
                    عدد الأسئلة
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      onClick={() => setSelectedCount(5)}
                      className={`py-3 rounded-xl text-sm font-display font-bold transition-all border-2 ${
                        selectedCount === 5
                          ? "border-primary-500 bg-primary-500/10 text-primary-400"
                          : "border-border bg-bg-card text-text-secondary hover:border-border-light"
                      }`}
                    >
                      قصير (5 أسئلة)
                    </button>
                    <button
                      onClick={() => setSelectedCount(15)}
                      className={`py-3 rounded-xl text-sm font-display font-bold transition-all border-2 ${
                        selectedCount === 15
                          ? "border-primary-500 bg-primary-500/10 text-primary-400"
                          : "border-border bg-bg-card text-text-secondary hover:border-border-light"
                      }`}
                    >
                      طويل (15 سؤالاً)
                    </button>
                  </div>
                </div>
              )}

              <button
                onClick={generateQuiz}
                disabled={!selectedSubject}
                className="w-full py-3 btn-gradient rounded-xl font-display font-bold transition-all disabled:opacity-30"
              >
                ابدأ الامتحان
              </button>
            </div>
          )}

          {/* Loading */}
          {loading && (
            <div className="text-center py-20">
              <Loader2 className="h-12 w-12 animate-spin text-primary-400 mx-auto mb-4" />
              <p className="text-text-secondary text-lg">
                جاري إنشاء الأسئلة...
              </p>
            </div>
          )}

          {/* Error */}
          {error && !loading && questions.length === 0 && (
            <div className="glass rounded-2xl p-8 text-center opacity-0 animate-fade-up">
              <p className="text-red-400 text-lg font-bold mb-3">{error}</p>
              <button
                onClick={() => {
                  setError(null);
                }}
                className="px-6 py-2.5 rounded-xl border border-border text-text-secondary hover:text-primary-400 hover:border-primary-500/30 transition-all text-sm"
              >
                حاول مرة تانية
              </button>
            </div>
          )}

          {/* Questions */}
          {questions.length > 0 && (
            <>
              {/* Score Banner */}
              {submitted && score && (
                <div
                  className={`rounded-2xl p-6 mb-6 text-center border-2 animate-score-reveal ${scoreBannerClass(score.percent)}`}
                >
                  <p className="text-3xl font-display font-bold text-text-primary mb-2">
                    {score.percent}%
                  </p>
                  {hasNonMCQ ? (
                    <p className="text-text-secondary text-sm">
                      {score.earned} / {score.total} درجة
                    </p>
                  ) : (
                    <p className="text-text-secondary text-sm">
                      {score.earned} / {score.total} إجابة صحيحة
                    </p>
                  )}
                  <p className="text-text-secondary mt-1">
                    {score.percent >= 70
                      ? "ممتاز! أحسنت 🎉"
                      : score.percent >= 50
                        ? "جيد، واصل المذاكرة 💪"
                        : "محتاج تراجع أكثر 📚"}
                  </p>
                  {/* Non-MCQ disclaimer for client-side scoring */}
                  {hasNonMCQ && !quizId && submitted && (
                    <p className="text-primary-400 text-xs mt-2">
                      يرجى تسجيل الدخول للتصحيح الآلي للأسئلة غير الاختيارية
                    </p>
                  )}
                  {quizId && (
                    <Link
                      href={`/quiz/${quizId}/results`}
                      className="inline-block mt-3 text-sm text-primary-400 hover:text-primary-300 underline"
                    >
                      عرض النتائج التفصيلية
                    </Link>
                  )}
                </div>
              )}

              {/* Render questions — show results inline after submission */}
              {!submitted
                ? questions.map((q, qi) => (
                    <QuestionRenderer
                      key={qi}
                      question={q.question}
                      questionType={q.type}
                      questionIndex={qi}
                      answer={answers[qi] || ""}
                      onAnswerChange={(val) => handleAnswerChange(qi, val)}
                      submitted={false}
                      disabled={submitting || submissionLocked}
                      options={q.options}
                      correctAnswer={q.correctAnswer}
                    />
                  ))
                : /* After submission: show inline results */
                  resultQuestions.length > 0
                  ? resultQuestions.map((rq, qi) => (
                      <QuestionResult
                        key={rq.id}
                        question={rq.question_text}
                        questionType={rq.question_type}
                        orderNum={rq.order_num}
                        userAnswer={rq.user_answer}
                        correctAnswer={rq.correct_answer}
                        explanation={rq.explanation}
                        gradingFeedback={rq.grading_feedback}
                        score={rq.score}
                        maxScore={rq.max_score}
                        options={rq.options}
                        explanationExpanded={expandedExplanation === qi}
                        onToggleExplanation={() =>
                          setExpandedExplanation(
                            expandedExplanation === qi ? null : qi,
                          )
                        }
                      />
                    ))
                  : /* Fallback for client-side scoring (no resultQuestions from server) */
                    questions.map((q, qi) => (
                      <QuestionRenderer
                        key={qi}
                        question={q.question}
                        questionType={q.type}
                        questionIndex={qi}
                        answer={answers[qi] || ""}
                        onAnswerChange={() => {}}
                        submitted={true}
                        disabled={true}
                        options={q.options}
                        correctAnswer={q.correctAnswer}
                      />
                    ))}

              {error && (
                <p
                  role="status"
                  className="rounded-xl border border-border p-4 mb-4 text-text-secondary"
                >
                  {error}
                </p>
              )}
              {submitting && gradingProgress && <p role="status" className="mb-4 text-text-secondary">إجاباتك محفوظة والامتحان قيد التصحيح. تقدر تغادر الصفحة وتتابع النتيجة من <Link href="/quiz?tab=history" onClick={() => setTab("history")} className="text-primary-400 underline">السجل</Link> بدون إعادة الامتحان.</p>}
              {submissionLocked && !submitted && !submitting && quizId && (
                <Link
                  className="block mb-4 text-primary-400 underline"
                  href={`/quiz/${quizId}`}
                >
                  افتح صفحة الامتحان للمتابعة
                </Link>
              )}
              {/* Actions */}
              <div className="flex gap-3">
                {!submitted ? (
                  <button
                    onClick={submitQuiz}
                    disabled={!allAnswered || submitting}
                    className="flex-1 py-3 btn-gradient rounded-xl font-display font-bold transition-all disabled:opacity-30 flex items-center justify-center gap-2"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        {submitButtonText}
                      </>
                    ) : (
                      submitButtonText
                    )}
                  </button>
                ) : (
                  <button
                    onClick={resetQuiz}
                    className="flex-1 py-3 btn-gradient rounded-xl hover:bg-primary-400 font-display font-bold transition-all flex items-center justify-center gap-2"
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
              <Loader2 className="h-10 w-10 animate-spin text-primary-400 mx-auto mb-3" />
              <p className="text-text-secondary">جاري التحميل...</p>
            </div>
          ) : historyError ? (
            <div role="alert" className="p-6 text-center">
              <p>تعذّر تحميل سجل الامتحانات.</p>
              <button
                className="btn-gradient mt-3 px-4 py-2 rounded-xl"
                onClick={() => loadHistory()}
              >
                إعادة المحاولة
              </button>
            </div>
          ) : history.length === 0 ? (
            <div className="glass rounded-2xl p-8 text-center">
              <Trophy className="h-12 w-12 text-text-muted mx-auto mb-4" />
              <p className="text-text-secondary text-lg mb-2">
                لا توجد امتحانات سابقة
              </p>
              <p className="text-text-muted text-sm">
                ابدأ أول امتحان من تبويب &quot;امتحان جديد&quot;
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {history.map((quiz) => (
                <Link
                  key={quiz.id}
                  href={quiz.status === "completed" ? `/quiz/${quiz.id}/results` : `/quiz/${quiz.id}`}
                  className="glass rounded-xl p-4 flex items-center gap-4 hover:bg-bg-raised/80 transition-colors group block"
                >
                  <span className="text-2xl shrink-0">
                    {quiz.subjects?.icon || "📋"}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-text-primary font-medium truncate">
                      {quiz.subjects?.name_ar || "مادة غير معروفة"}
                    </p>
                    <p className="text-text-muted text-sm">
                      {quiz.question_count} أسئلة ·{" "}
                      {formatDate(quiz.created_at)}
                    </p>
                  </div>
                  <div className="text-left shrink-0 flex items-center gap-2">
                    {quiz.status === "completed" ? <span className={`text-lg font-bold ${scoreColor(quiz.score ?? 0)}`}>{quiz.score}%</span>
                      : <span className="text-sm font-bold text-primary-400 flex items-center gap-2">
                        {quiz.status === "grading" && <Loader2 size={16} className="animate-spin" />}
                        {quiz.status === "grading" ? "قيد التصحيح" : quiz.status === "review_required" ? "تعذّر التصحيح · الإجابات محفوظة" : "لم يُسلّم بعد"}
                      </span>}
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
