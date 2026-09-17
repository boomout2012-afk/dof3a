import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), generate: vi.fn() }));
vi.mock("@/lib/auth/require-auth", () => ({ requireAuth: async () => ({ user: { id: "student" }, error: null }) }));
vi.mock("@/lib/payments/server", () => ({ createPaymentServiceClient: () => ({ rpc: mocks.rpc }) }));
vi.mock("@/lib/ai", () => ({ getProvider: () => ({ generateText: mocks.generate }) }));
import { POST } from "@/app/api/quiz/submit/route";
import { POST as grade } from "@/app/api/quiz/grade/route";

const quizId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const questionId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
function request() {
  return new NextRequest("http://localhost/api/quiz/submit", { method: "POST", body: JSON.stringify({ quizId, answers: [{ questionId, answer: "answer" }] }) });
}
beforeEach(() => { mocks.rpc.mockReset(); mocks.generate.mockReset(); });

describe("metered quiz completion", () => {
  it("retires arbitrary standalone grading", async () => { expect((await grade()).status).toBe(410); });
  it("returns a saved completion without AI calls or another quota debit", async () => {
    mocks.rpc.mockResolvedValue({ data: { state: "completed", result: { quizId, score: 80 } }, error: null });
    expect(await (await POST(request())).json()).toEqual({ quizId, score: 80 });
    expect(mocks.generate).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
  it("returns retryable in-progress for a competing grading lease", async () => {
    mocks.rpc.mockResolvedValue({ data: { state: "in_progress" }, error: null });
    const res = await POST(request());
    expect(res.status).toBe(202);
    expect(await res.json()).toMatchObject({ error: "grading_in_progress", retryable: true });
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it("requires regeneration for unmetered legacy pending quizzes", async () => {
    mocks.rpc.mockResolvedValue({ data: { state: "regenerate" }, error: null });
    expect((await POST(request())).status).toBe(409);
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it("fails closed before AI when the lease database is unavailable", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "offline" } });
    const res = await POST(request());
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ retryable: true });
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it("checkpoints numeric MCQ results without AI or a second quota charge", async () => {
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === "begin_quiz_grading"
      ? { state: "acquired", token: "token", questions: [{ id: questionId, earned_score: null, max_score: 1, question_type: "mcq", user_answer: "A", correct_answer: "A" }] }
      : { quizId, score: 100 }, error: null }));
    expect((await POST(request())).status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("save_quiz_question_score", expect.objectContaining({ p_score: 1 }));
    expect(mocks.generate).not.toHaveBeenCalled();
    expect(mocks.rpc.mock.calls.map((c) => c[0])).toEqual(["begin_quiz_grading", "save_quiz_question_score", "finish_quiz_grading"]);
  });
  it("reuses successful checkpoints after a lease retry", async () => {
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === "begin_quiz_grading"
      ? { state: "acquired", token: "token", questions: [{ id: questionId, earned_score: 2, max_score: 2 }] }
      : { quizId, score: 100 }, error: null }));
    expect((await POST(request())).status).toBe(200);
    expect(mocks.generate).not.toHaveBeenCalled();
    expect(mocks.rpc.mock.calls.map((c) => c[0])).toEqual(["begin_quiz_grading", "finish_quiz_grading"]);
  });
  it("leaves failed AI work retryable without inventing a zero score", async () => {
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === "begin_quiz_grading"
      ? { state: "acquired", token: "token", questions: [{ id: questionId, earned_score: null, max_score: 2, question_type: "essay", user_answer: "answer", question_text: "question", correct_answer: "model" }] }
      : true, error: null }));
    mocks.generate.mockRejectedValue(new Error("provider unavailable"));
    expect((await POST(request())).status).toBe(503);
    expect(mocks.rpc.mock.calls.map((c) => c[0])).toEqual(["begin_quiz_grading", "prepare_quiz_question", "release_quiz_grading"]);
  });
});
