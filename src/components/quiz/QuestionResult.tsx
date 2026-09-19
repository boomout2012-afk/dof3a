"use client";

import MathMarkdown from "@/components/MathMarkdown";
import type { QuestionType } from "@/lib/quiz-types";
import { Check, X } from "lucide-react";

interface QuestionResultProps {
  /** Question text */
  question: string;
  /** Question type */
  questionType: QuestionType;
  /** Display order number (1-based) */
  orderNum: number;
  /** Student's submitted answer */
  userAnswer: string | null;
  /** Correct/model answer */
  correctAnswer: string;
  /** Explanation text */
  explanation: string | null;
  /** AI grading feedback for non-MCQ */
  gradingFeedback: string | null;
  /** Earned score for this question */
  score: number | null;
  /** Maximum possible score */
  maxScore: number;
  /** MCQ options — required when questionType is 'mcq' */
  options?: Record<string, string> | null;
  /** Whether explanation is expanded */
  explanationExpanded: boolean;
  /** Toggle explanation visibility */
  onToggleExplanation: () => void;
}

/**
 * Renders a completed question in results view.
 * MCQ → option highlighting (correct/incorrect). Non-MCQ → student answer,
 * model answer, AI grading feedback, and score badge.
 */
export default function QuestionResult({
  question,
  questionType,
  orderNum,
  userAnswer,
  correctAnswer,
  explanation,
  gradingFeedback,
  score,
  maxScore,
  options,
  explanationExpanded,
  onToggleExplanation,
}: QuestionResultProps) {
  const isMCQ = questionType === "mcq";
  const wasAnswered = userAnswer !== null && userAnswer !== "";

  // For MCQ: simple correct/incorrect check
  const isCorrect = isMCQ
    ? userAnswer === correctAnswer
    : score !== null && score === maxScore;

  const isPartial = !isMCQ && score !== null && score > 0 && score < maxScore;

  return (
    <div className="glass rounded-2xl p-6 mb-4">
      {/* Question header with result indicator */}
      <div className="flex items-start gap-3 mb-4">
        {!isMCQ && score === null
          ? <span className="text-text-muted text-sm shrink-0" aria-label="الدرجة غير متاحة">—</span>
          : <ResultIndicator isCorrect={isCorrect} isPartial={isPartial} />}
        <div className="min-w-0 flex-1 font-bold text-text-primary">
          <MathMarkdown
            content={`${orderNum}. ${question}`}
            className="prose prose-sm max-w-none text-text-primary"
          />
        </div>
        {/* Score badge for non-MCQ */}
        {!isMCQ && score !== null && (
          <ScoreBadge score={score} maxScore={maxScore} />
        )}
        {!isMCQ && score === null && <span className="text-text-muted text-xs shrink-0">الدرجة غير متاحة</span>}
      </div>

      {/* MCQ: option highlighting */}
      {isMCQ && options ? (
        <MCQResult
          options={options}
          userAnswer={userAnswer}
          correctAnswer={correctAnswer}
        />
      ) : (
        /* Non-MCQ: answer blocks + feedback */
        <NonMCQResult
          userAnswer={userAnswer}
          correctAnswer={correctAnswer}
          gradingFeedback={gradingFeedback}
          wasAnswered={wasAnswered}
        />
      )}

      {/* Explanation toggle */}
      {explanation && (
        <>
          <button
            onClick={onToggleExplanation}
            className="mt-3 text-sm text-primary-400 hover:text-primary-300"
          >
            {explanationExpanded ? "إخفاء الشرح" : "عرض الشرح"}
          </button>
          {explanationExpanded && (
            <div className="mt-3 p-4 bg-primary-500/5 border border-primary-500/20 rounded-xl text-sm text-text-secondary">
              <MathMarkdown content={explanation} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ---------- Sub-components ---------- */

function ResultIndicator({
  isCorrect,
  isPartial,
}: {
  isCorrect: boolean;
  isPartial: boolean;
}) {
  if (isPartial) {
    return (
      <div className="mt-0.5 shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-sm font-bold bg-red-500/20 text-red-600 dark:text-red-400">
        ~
      </div>
    );
  }
  return (
    <div
      className={`mt-0.5 shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-sm font-bold ${
        isCorrect
          ? "bg-green-500/20 text-green-700 dark:text-green-400"
          : "bg-red-500/20 text-red-600 dark:text-red-400"
      }`}
    >
      {isCorrect ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
    </div>
  );
}

function ScoreBadge({
  score,
  maxScore,
}: {
  score: number;
  maxScore: number;
}) {
  const color =
    score === maxScore
      ? "bg-green-500/20 text-green-700 dark:text-green-400 border-green-600/30 dark:border-green-400/30"
      : "bg-red-500/20 text-red-600 dark:text-red-400 border-red-500/30";

  return (
    <span
      className={`shrink-0 px-2.5 py-1 rounded-lg text-sm font-bold border ${color}`}
    >
      {score}/{maxScore}
    </span>
  );
}

function MCQResult({
  options,
  userAnswer,
  correctAnswer,
}: {
  options: Record<string, string>;
  userAnswer: string | null;
  correctAnswer: string;
}) {
  return (
    <div className="space-y-2">
      {Object.entries(options).map(([key, value]) => {
        const isThisCorrect = key === correctAnswer;
        const isUserChoice = key === userAnswer;

        return (
          <div
            key={key}
            className={`w-full text-right px-4 py-3 rounded-xl border-2 flex items-center gap-3 ${
              isThisCorrect
                ? "border-green-600 dark:border-green-400 bg-green-500/10"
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
              <Check className="h-5 w-5 text-green-700 dark:text-green-400 shrink-0" />
            )}
            {isUserChoice && !isThisCorrect && (
              <X className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0" />
            )}
          </div>
        );
      })}
    </div>
  );
}

function NonMCQResult({
  userAnswer,
  correctAnswer,
  gradingFeedback,
  wasAnswered,
}: {
  userAnswer: string | null;
  correctAnswer: string;
  gradingFeedback: string | null;
  wasAnswered: boolean;
}) {
  return (
    <div className="space-y-3">
      {/* Student's answer */}
      <div className="p-4 bg-bg-card border border-border rounded-xl">
        <p className="text-text-muted text-xs mb-2">إجابتك:</p>
        {wasAnswered ? (
          <MathMarkdown
            content={userAnswer!}
            className="prose prose-sm max-w-none text-text-primary"
          />
        ) : (
          <p className="text-text-muted italic text-sm">لم يتم تقديم إجابة</p>
        )}
      </div>

      {/* Model answer */}
      <div className="p-4 bg-green-500/5 border border-green-600/20 dark:border-green-400/20 rounded-xl">
        <p className="text-green-700 dark:text-green-400 text-xs mb-2">الإجابة النموذجية:</p>
        <MathMarkdown
          content={correctAnswer}
          className="prose prose-sm max-w-none text-text-primary"
        />
      </div>

      {/* AI grading feedback */}
      {gradingFeedback && (
        <div className="p-4 bg-red-500/5 border border-red-500/20 rounded-xl">
          <p className="text-red-600 dark:text-red-400 text-xs mb-2">تقييم المصحح:</p>
          <MathMarkdown
            content={gradingFeedback}
            className="prose prose-sm max-w-none text-text-secondary"
          />
        </div>
      )}
    </div>
  );
}
