interface SavedQuestionAnswer {
  id: string;
  user_answer: string | null;
}

/** Merge a refreshed saved exam into the student's current answer draft. */
export function mergeQuizReviewAnswers(
  previous: Record<string, string>,
  questions: SavedQuestionAnswer[],
  status: string,
): Record<string, string> {
  const submitted = status !== "pending" || questions.some(question => question.user_answer !== null);
  return Object.fromEntries(questions.map(question => [
    question.id,
    submitted ? question.user_answer ?? "" : previous[question.id] ?? "",
  ]));
}

export interface QuizReviewDraft {
  answers: Record<string, string>;
  locked: boolean;
}

/** Accept fresh server confirmation without allowing older reads to change a submission. */
export function reconcileQuizReviewDraft(
  previous: QuizReviewDraft,
  questions: SavedQuestionAnswer[],
  status: string,
  requestRevision: number,
  currentRevision: number,
): QuizReviewDraft {
  if (requestRevision !== currentRevision) return previous;
  return {
    answers: mergeQuizReviewAnswers(previous.answers, questions, status),
    locked: status !== "pending" || questions.some(question => question.user_answer !== null),
  };
}
