import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: mocks.getUser },
    from: mocks.from,
  }),
}));
import { GET } from "@/app/api/quiz/[quizId]/route";

const quizId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const selectQuestions = vi.fn();
const orderQuestions = vi.fn();
const eqQuestions = vi.fn();
const quizResult = vi.fn();
const savedQuestion = {
  id: "question", question_type: "mcq", correct_answer: "A",
  user_answer: "A", max_score: 1, grading_feedback: null, order_num: 1,
};
const load = () => GET(new NextRequest(`http://localhost/api/quiz/${quizId}`), {
  params: Promise.resolve({ quizId }),
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: "student" } } });
  quizResult.mockResolvedValue({ data: { id: quizId, user_id: "student", score: 100, status: "completed" }, error: null });
  orderQuestions.mockResolvedValue({ data: [{ ...savedQuestion, earned_score: 1 }], error: null });
  const questions = { select: selectQuestions, eq: eqQuestions, order: orderQuestions };
  selectQuestions.mockReturnValue(questions);
  eqQuestions.mockReturnValue(questions);
  mocks.from.mockImplementation((table: string) => table === "quizzes"
    ? { select: () => ({ eq: () => ({ single: quizResult }) }) }
    : questions);
});

describe("saved exam review", () => {
  it("preserves numeric scores after the migration", async () => {
    const response = await load();
    expect(response.status).toBe(200);
    expect((await response.json()).questions[0].earned_score).toBe(1);
    expect(orderQuestions).toHaveBeenCalledTimes(1);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("loads legacy completed exams when earned_score does not exist", async () => {
    orderQuestions.mockResolvedValueOnce({ data: null, error: {
      code: "42703", message: "column quiz_questions.earned_score does not exist",
    }}).mockResolvedValueOnce({ data: [savedQuestion], error: null });
    const response = await load();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ quiz: { score: 100 }, questions: [savedQuestion] });
    expect(selectQuestions.mock.calls[1][0]).not.toContain("earned_score");
    expect(eqQuestions.mock.calls).toEqual([["quiz_id", quizId], ["quiz_id", quizId]]);
    expect(orderQuestions).toHaveBeenLastCalledWith("order_num", { ascending: true });
  });

  it.each([
    { code: "42501", message: "permission denied" },
    { code: "42703", message: "column quiz_questions.question_text does not exist" },
  ])("does not hide unrelated errors: $code $message", async (error) => {
    orderQuestions.mockResolvedValue({ data: null, error });
    expect((await load()).status).toBe(500);
    expect(orderQuestions).toHaveBeenCalledTimes(1);
  });

  it("reports a failed legacy read instead of returning an empty result", async () => {
    orderQuestions.mockResolvedValueOnce({ data: null, error: {
      code: "42703", message: "column quiz_questions.earned_score does not exist",
    }}).mockResolvedValueOnce({ data: null, error: { code: "offline", message: "offline" } });
    expect((await load()).status).toBe(500);
  });

  it("rejects unauthenticated requests before reading exams", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    expect((await load()).status).toBe(401);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("does not read another student's questions", async () => {
    quizResult.mockResolvedValue({ data: { user_id: "someone-else" }, error: null });
    expect((await load()).status).toBe(403);
    expect(selectQuestions).not.toHaveBeenCalled();
  });

  it("returns 404 for a missing or inaccessible exam", async () => {
    quizResult.mockResolvedValue({ data: null, error: null });
    expect((await load()).status).toBe(404);
    expect(selectQuestions).not.toHaveBeenCalled();
  });
});
