"use client";

import MathMarkdown from "@/components/MathMarkdown";
import type { QuestionType } from "@/lib/quiz-types";
import { Check, X } from "lucide-react";

interface QuestionRendererProps {
  /** Question text */
  question: string;
  /** Question type — determines which input control to render */
  questionType: QuestionType;
  /** 0-based question index for numbering */
  questionIndex: number;
  /** Current answer value */
  answer: string;
  /** Called when the student changes their answer */
  onAnswerChange: (value: string) => void;
  /** Whether the quiz has been submitted (disables inputs) */
  submitted: boolean;
  /** Whether input is explicitly disabled */
  disabled: boolean;
  /** MCQ options — required when questionType is 'mcq' */
  options?: Record<string, string> | null;
  /** Correct answer — shown after submission for MCQ */
  correctAnswer?: string;
}

/**
 * Renders a single question with the appropriate input control based on question type.
 * MCQ → radio-style option buttons, short_answer → text input, essay → textarea,
 * calculation → textarea with live LaTeX preview.
 */
export default function QuestionRenderer({
  question,
  questionType,
  questionIndex,
  answer,
  onAnswerChange,
  submitted,
  disabled,
  options,
  correctAnswer,
}: QuestionRendererProps) {
  const inputDisabled = submitted || disabled;

  return (
    <div className="glass rounded-2xl p-6 mb-4">
      {/* Question header */}
      <div className="font-bold text-text-primary mb-4">
        <MathMarkdown
          content={`${questionIndex + 1}. ${question}`}
          className="prose prose-sm max-w-none text-text-primary inline"
        />
      </div>

      {/* Input control by type */}
      {questionType === "mcq" && options ? (
        <MCQInput
          options={options}
          selectedAnswer={answer}
          correctAnswer={correctAnswer}
          submitted={submitted}
          disabled={inputDisabled}
          onSelect={onAnswerChange}
        />
      ) : questionType === "short_answer" ? (
        <ShortAnswerInput
          answer={answer}
          disabled={inputDisabled}
          onChange={onAnswerChange}
        />
      ) : questionType === "essay" ? (
        <EssayInput
          answer={answer}
          disabled={inputDisabled}
          onChange={onAnswerChange}
        />
      ) : questionType === "calculation" ? (
        <CalculationInput
          answer={answer}
          disabled={inputDisabled}
          onChange={onAnswerChange}
        />
      ) : (
        /* Fallback — treat unknown types as short_answer */
        <ShortAnswerInput
          answer={answer}
          disabled={inputDisabled}
          onChange={onAnswerChange}
        />
      )}
    </div>
  );
}

/* ---------- MCQ ---------- */

function MCQInput({
  options,
  selectedAnswer,
  correctAnswer,
  submitted,
  disabled,
  onSelect,
}: {
  options: Record<string, string>;
  selectedAnswer: string;
  correctAnswer?: string;
  submitted: boolean;
  disabled: boolean;
  onSelect: (key: string) => void;
}) {
  return (
    <div className="space-y-2">
      {Object.entries(options).map(([key, value]) => {
        const isSelected = selectedAnswer === key;
        const isCorrect = key === correctAnswer;
        const showResult = submitted;

        return (
          <button
            key={key}
            onClick={() => !disabled && onSelect(key)}
            disabled={disabled}
            className={`w-full text-right px-4 py-3 rounded-xl border-2 transition-all flex items-center gap-3 ${
              showResult && isCorrect
                ? "border-green-600 dark:border-green-400 bg-green-500/10"
                : showResult && isSelected && !isCorrect
                  ? "border-red-500 bg-red-500/10"
                  : isSelected
                    ? "border-primary-500 bg-primary-500/5"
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
              <Check className="h-5 w-5 text-green-700 dark:text-green-400 shrink-0" />
            )}
            {showResult && isSelected && !isCorrect && (
              <X className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0" />
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Short Answer ---------- */

function ShortAnswerInput({
  answer,
  disabled,
  onChange,
}: {
  answer: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <input
      type="text"
      dir="rtl"
      value={answer}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      placeholder="اكتب إجابتك هنا"
      className="w-full px-4 py-3 rounded-xl border-2 border-border bg-bg-card text-text-primary placeholder-text-muted focus:border-primary-500 focus:ring-1 focus:ring-primary-500/30 outline-none transition-all disabled:opacity-50 disabled:cursor-not-allowed"
    />
  );
}

/* ---------- Essay ---------- */

function EssayInput({
  answer,
  disabled,
  onChange,
}: {
  answer: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <textarea
        dir="rtl"
        value={answer}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        placeholder="اكتب إجابتك هنا..."
        rows={5}
        className="w-full px-4 py-3 rounded-xl border-2 border-border bg-bg-card text-text-primary placeholder-text-muted focus:border-primary-500 focus:ring-1 focus:ring-primary-500/30 outline-none transition-all resize-y min-h-[120px] disabled:opacity-50 disabled:cursor-not-allowed"
      />
      <p className="text-text-muted text-xs mt-1 text-left" dir="ltr">
        {answer.length} حرف
      </p>
    </div>
  );
}

/* ---------- Calculation ---------- */

function CalculationInput({
  answer,
  disabled,
  onChange,
}: {
  answer: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <textarea
        dir="rtl"
        value={answer}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        placeholder="اكتب الحل هنا... يمكنك استخدام LaTeX (مثال: $F = ma$)"
        rows={5}
        className="w-full px-4 py-3 rounded-xl border-2 border-border bg-bg-card text-text-primary placeholder-text-muted focus:border-primary-500 focus:ring-1 focus:ring-primary-500/30 outline-none transition-all resize-y min-h-[120px] disabled:opacity-50 disabled:cursor-not-allowed"
      />
      {/* Live LaTeX preview */}
      {answer.trim() && (
        <div className="mt-3 p-4 bg-bg-card border border-border rounded-xl">
          <p className="text-text-muted text-xs mb-2">معاينة:</p>
          <MathMarkdown
            content={answer}
            className="prose prose-sm max-w-none text-text-primary"
          />
        </div>
      )}
    </div>
  );
}
