import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), generate: vi.fn(), subjects: vi.fn(), after: vi.fn() }));
vi.mock("next/server", async (importOriginal) => ({ ...await importOriginal<typeof import("next/server")>(), after: mocks.after }));
vi.mock("@/lib/auth/require-auth", () => ({ requireAuth: async () => ({ user: { id: "student" }, error: null }) }));
vi.mock("@/lib/payments/server", () => ({ createPaymentServiceClient: () => ({ rpc: mocks.rpc }) }));
vi.mock("@/lib/ai", () => ({ getProvider: () => ({ generateText: mocks.generate }) }));
vi.mock("@/lib/subjects", () => ({ getSubjectsFromDB: mocks.subjects }));
import { POST } from "@/app/api/quiz/submit/route";
import { POST as grade } from "@/app/api/quiz/grade/route";

const quizId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const questionId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
function request() {
  return new NextRequest("http://localhost/api/quiz/submit", { method: "POST", body: JSON.stringify({ quizId, answers: [{ questionId, answer: "answer" }] }) });
}
beforeEach(() => { mocks.rpc.mockReset(); mocks.generate.mockReset(); mocks.after.mockReset(); mocks.subjects.mockReset().mockResolvedValue([]); });
afterEach(() => { vi.useRealTimers(); });

const essay = { id: questionId, earned_score: null, max_score: 2, question_type: "essay", user_answer: "answer", question_text: "question", correct_answer: "model" };

describe("metered quiz completion", () => {
  it("acknowledges saved answers before background grading and survives client cancellation", async () => {
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === "begin_quiz_grading"
      ? { state: "acquired", token: "token", questions: [essay] } : name === "finish_quiz_grading" ? { quizId, score: 100 } : true, error: null }));
    mocks.generate.mockResolvedValue("Score: 2/2");
    const controller = new AbortController();
    const response = await POST(new NextRequest("http://localhost/api/quiz/submit", {
      method: "POST", headers: { Prefer: "respond-async" }, signal: controller.signal,
      body: JSON.stringify({ quizId, answers: [{ questionId, answer: "answer" }] }),
    }));
    expect(response.status).toBe(202);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.generate).not.toHaveBeenCalled();
    controller.abort();
    await mocks.after.mock.calls[0][0]();
    expect(mocks.generate.mock.calls[0][2].signal.aborted).toBe(false);
    expect(mocks.rpc).toHaveBeenCalledWith("finish_quiz_grading", expect.anything());
  });

  it("resumes using server-owned answers rather than requiring the student to retake the exam", async () => {
    mocks.rpc.mockResolvedValue({ data: { state: "in_progress" }, error: null });
    expect((await POST(new NextRequest("http://localhost/api/quiz/submit", { method: "POST", body: JSON.stringify({ quizId }) }))).status).toBe(202);
    expect(mocks.rpc).toHaveBeenCalledWith("begin_quiz_grading", { p_user_id: "student", p_quiz_id: quizId, p_answers: null });
  });

  it.each([5, 15])("grades %i written questions in bounded parallel batches", async (count) => {
    vi.useFakeTimers(); vi.setSystemTime(0);
    let active = 0; let peak = 0;
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === "begin_quiz_grading"
      ? { state: "acquired", token: "token", questions: Array.from({ length: count }, (_, index) => ({ ...essay, id: `q${index}` })) }
      : name === "finish_quiz_grading" ? { quizId, score: 100 } : true, error: null }));
    mocks.generate.mockImplementation(async () => {
      peak = Math.max(peak, ++active);
      await new Promise(resolve => setTimeout(resolve, 1000));
      active--; return "Score: 2/2";
    });
    const response = POST(request());
    const elapsed = Math.ceil(count / 4) * 1000;
    await vi.advanceTimersByTimeAsync(elapsed);
    expect((await response).status).toBe(200);
    expect(peak).toBe(4);
    expect(mocks.generate).toHaveBeenCalledTimes(count);
    expect(mocks.rpc.mock.calls.filter(call => call[0] === "save_quiz_question_score")).toHaveLength(count);
    expect(Date.now()).toBe(elapsed);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps an exhausted review visible without launching more AI work", async () => {
    mocks.rpc.mockResolvedValue({ data: { state: "review_required" }, error: null });
    expect((await POST(request())).status).toBe(409);
    expect(mocks.generate).not.toHaveBeenCalled();
  });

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
    expect((await POST(request())).status).toBe(202);
    expect(mocks.rpc.mock.calls.map((c) => c[0])).toEqual(["begin_quiz_grading", "prepare_quiz_question", "release_quiz_grading"]);
  });

  it.each(["إجابة غير صحيحة", "Some cells divide into 1/2.", "الدرجة: N/2", "Score: 4/2"])("never checkpoints malformed model output: %s", async (output) => {
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === "begin_quiz_grading"
      ? { state: "acquired", token: "token", questions: [essay] } : true, error: null }));
    mocks.generate.mockResolvedValue(output);
    expect((await POST(request())).status).toBe(202);
    expect(mocks.rpc.mock.calls.map((call) => call[0])).toEqual(["begin_quiz_grading", "prepare_quiz_question", "release_quiz_grading"]);
  });

  it("continues partial checkpoints on the next request without grading a question twice", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const saved = new Set<string>();
    const secondId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    mocks.rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
      if (name === "begin_quiz_grading") return { data: { state: "acquired", token: "token", questions: [essay, { ...essay, id: secondId }].map((q) => ({ ...q, earned_score: saved.has(q.id) ? 2 : null })) }, error: null };
      if (name === "save_quiz_question_score") saved.add(args.p_question_id as string);
      return { data: name === "finish_quiz_grading" ? { quizId, score: 100 } : true, error: null };
    });
    mocks.generate.mockResolvedValueOnce("الدرجة: ٢/٢").mockRejectedValueOnce(new Error("temporary failure")).mockResolvedValue("الدرجة: ٢/٢");
    const partial = await POST(request());
    expect(partial.status).toBe(202);
    expect(partial.headers.get("Retry-After")).toBe("5");
    expect(saved).toEqual(new Set([questionId]));
    expect(mocks.rpc).not.toHaveBeenCalledWith("finish_quiz_grading", expect.anything());
    expect((await POST(request())).status).toBe(200);
    expect(saved).toEqual(new Set([questionId, secondId]));
    expect(mocks.generate).toHaveBeenCalledTimes(3);
  });

  it("aborts the real provider at the remaining deadline and releases only after it settles", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    let settled = false;
    let providerSignal: AbortSignal | undefined;
    mocks.rpc.mockImplementation(async (name: string) => {
      if (name === "begin_quiz_grading") {
        vi.setSystemTime(10_000);
        return { data: { state: "acquired", token: "token", questions: [essay] }, error: null };
      }
      if (name === "release_quiz_grading") expect(settled).toBe(true);
      return { data: true, error: null };
    });
    mocks.generate.mockImplementation((_prompt: string, _system: string, options: { signal: AbortSignal }) => new Promise((_resolve, reject) => {
      providerSignal = options.signal;
      options.signal.addEventListener("abort", () => { settled = true; reject(options.signal.reason); }, { once: true });
    }));
    const response = POST(request());
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(34_999);
    expect(providerSignal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect((await response).status).toBe(202);
    expect(providerSignal?.aborted).toBe(true);
    expect(mocks.rpc.mock.calls.map((call) => call[0])).toEqual(["begin_quiz_grading", "prepare_quiz_question", "release_quiz_grading"]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("stops exhausted grading attempts before another provider request", async () => {
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === "begin_quiz_grading"
      ? { state: "acquired", token: "token", questions: [essay] } : false, error: null }));
    const response = await POST(request());
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ retryable: false, error: "grading_review_required" });
    expect(mocks.generate).not.toHaveBeenCalled();
  });

  it("grades English subjects with the English prompt", async () => {
    mocks.subjects.mockResolvedValue([{ id: "english-subject", nameEn: "English Language" }]);
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === "begin_quiz_grading"
      ? { state: "acquired", token: "token", subjectId: "english-subject", questions: [essay] } : true, error: null }));
    mocks.generate.mockResolvedValue("Score: 2/2\nCorrect.");
    expect((await POST(request())).status).toBe(200);
    expect(mocks.generate.mock.calls[0][0]).toContain("Score:");
    expect(mocks.generate.mock.calls[0][0]).not.toContain("ابدأ بـ");
  });
});
