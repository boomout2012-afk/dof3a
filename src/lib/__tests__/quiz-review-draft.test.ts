import { describe, expect, it } from "vitest";
import { mergeQuizReviewAnswers, reconcileQuizReviewDraft } from "../quiz-review-draft";

describe("saved exam refreshes", () => {
  const questions = [{ id: "essay", user_answer: null }, { id: "mcq", user_answer: null }];

  it("preserves an unsent draft when another exam's review triggers a background refresh", () => {
    const draft = { essay: "My unfinished explanation", mcq: "B" };
    expect(mergeQuizReviewAnswers(draft, questions, "pending")).toEqual(draft);
  });

  it("preserves an intentionally cleared answer while adding newly loaded questions", () => {
    expect(mergeQuizReviewAnswers({ essay: "" }, questions, "pending"))
      .toEqual({ essay: "", mcq: "" });
  });

  it("uses accepted server answers even when this tab contains a different unsent draft", () => {
    expect(mergeQuizReviewAnswers({ essay: "Edited in another tab", mcq: "B" }, [
      { id: "essay", user_answer: "Submitted answer" }, { id: "mcq", user_answer: "" },
    ], "grading")).toEqual({ essay: "Submitted answer", mcq: "" });
  });

  it("recognizes legacy submitted answers even before their pending status is migrated", () => {
    expect(mergeQuizReviewAnswers({ essay: "Local draft", mcq: "B" }, [
      { id: "essay", user_answer: "Saved answer" }, { id: "mcq", user_answer: null },
    ], "pending")).toEqual({ essay: "Saved answer", mcq: "" });
  });

  it("does not carry answers from another exam into the current question set", () => {
    expect(mergeQuizReviewAnswers({ other: "Different exam" }, questions, "pending"))
      .toEqual({ essay: "", mcq: "" });
  });
});

describe("submission confirmation and refresh ordering", () => {
  const questions = [{ id: "essay", user_answer: null }];
  const draft = { answers: { essay: "Preserve this draft" }, locked: false };

  it("restores editing after a rejected submission when a fresh read confirms it is still pending", () => {
    expect(reconcileQuizReviewDraft({ ...draft, locked: true }, questions, "pending", 2, 2))
      .toEqual(draft);
  });

  it("keeps editing locked when the fresh read confirms the submission was accepted", () => {
    expect(reconcileQuizReviewDraft(draft, [{ id: "essay", user_answer: "Accepted answer" }], "grading", 2, 2))
      .toEqual({ answers: { essay: "Accepted answer" }, locked: true });
  });

  it("ignores a pending read started before the submission or its confirmation changed", () => {
    const accepted = { answers: { essay: "Accepted answer" }, locked: true };
    expect(reconcileQuizReviewDraft(accepted, questions, "pending", 1, 2)).toBe(accepted);
  });
});
