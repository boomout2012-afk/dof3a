import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), usage: vi.fn(), structured: vi.fn(), text: vi.fn(), persist: vi.fn() }));
vi.mock("@/lib/auth/require-auth", () => ({ requireAuth: mocks.auth }));
vi.mock("@/lib/usage", () => ({ checkUsage: mocks.usage, usageUnavailableResponse: () => Response.json({ error: "usage_unavailable" }, { status: 503 }) }));
vi.mock("@/lib/payments/server", () => ({ createPaymentServiceClient: () => ({ rpc: mocks.persist }) }));
vi.mock("@/lib/rag/retriever", () => ({ retrieveRelevantChunks: async () => [] }));
vi.mock("@/lib/subjects", () => ({ resolveSubjectId: async () => "resolved-subject" }));
vi.mock("@/lib/ai", () => ({ getProvider: () => ({ generateJSON: mocks.structured, generateText: mocks.text }) }));
import { POST } from "@/app/api/quiz/generate/route";

const question = { type: "mcq", question: String.raw`Evaluate \(\dfrac{1}{2}\).`, options: { A: "0.5", B: "1", C: "2", D: "4" }, correctAnswer: "A", explanation: "One half is 0.5" };
function request() { return new NextRequest("https://dof3a.example/api/quiz/generate", { method: "POST", body: JSON.stringify({ subjectId: "math", count: 1 }) }); }
beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "student" }, supabase: {}, error: null });
  mocks.usage.mockResolvedValue({ allowed: true, dailyLimit: 5, remaining: 4 });
  mocks.structured.mockResolvedValue([question]);
  // The old free-text path reproduces the production bad-escape error.
  mocks.text.mockResolvedValue(String.raw`[{"type":"mcq","question":"\dfrac{1}{2}"}]`);
  mocks.persist.mockImplementation(async (_name: string, args: { p_quiz_id: string }) => ({ data: args.p_quiz_id, error: null }));
});

describe("structured quiz generation boundaries", () => {
  it("persists escaped math from one structured request tied to the metered student", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.questions[0].question).toBe(question.question);
    expect(mocks.text).not.toHaveBeenCalled();
    expect(mocks.structured).toHaveBeenCalledOnce();
    expect(mocks.structured).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ type: "array" }), undefined, { signal: expect.any(AbortSignal) });
    expect(mocks.usage).toHaveBeenCalledOnce();
    expect(mocks.persist).toHaveBeenCalledExactlyOnceWith("quiz_persist_generated", {
      p_user_id: "student", p_quiz_id: mocks.usage.mock.calls[0][3], p_subject_id: "resolved-subject", p_chapter: null,
      p_questions: [expect.objectContaining({ id: result.questions[0].id, quiz_id: result.quizId, question_text: question.question, correct_answer: "A", max_score: 1, order_num: 1 })],
    });
  });
  it.each([
    { ...question, type: "unknown" },
    { ...question, question: { text: "bad shape" } },
    { ...question, correctAnswer: "Z" },
    { ...question, options: { A: "one" } },
    { type: "essay", question: "Explain", explanation: "Explain", modelAnswer: " " },
  ])("rejects malformed model content before privileged writes: %j", async (output) => {
    mocks.structured.mockResolvedValue([output]);
    expect((await POST(request())).status).toBe(502);
    expect(mocks.persist).not.toHaveBeenCalled();
  });
  it.each([0, 21])("rejects %i generated questions before persistence", async count => {
    mocks.structured.mockResolvedValue(Array.from({ length: count }, () => question));
    expect((await POST(request())).status).toBe(502);
    expect(mocks.persist).not.toHaveBeenCalled();
  });
  it.each([["short_answer", 2], ["essay", 5], ["calculation", 3]])("preserves reference answers and server scores for %s", async (type, maxScore) => {
    const modelAnswer = String.raw`The answer is \(\frac{1}{2}\).`;
    mocks.structured.mockResolvedValue([{ type, question: "Explain your answer", modelAnswer, explanation: "A complete reference answer", maxScore: 999 }]);
    expect((await POST(request())).status).toBe(200);
    expect(mocks.persist).toHaveBeenCalledWith("quiz_persist_generated", expect.objectContaining({ p_questions: [expect.objectContaining({ question_type: type, correct_answer: modelAnswer, options: null, max_score: maxScore })] }));
  });
  it("does not charge or call a provider before authentication", async () => {
    mocks.auth.mockResolvedValue({ error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) });
    expect((await POST(request())).status).toBe(401);
    expect(mocks.usage).not.toHaveBeenCalled();
    expect(mocks.structured).not.toHaveBeenCalled();
  });
  it("does not call a provider when the daily allowance is exhausted", async () => {
    mocks.usage.mockResolvedValue({ allowed: false, dailyLimit: 5, remaining: 0 });
    expect((await POST(request())).status).toBe(429);
    expect(mocks.structured).not.toHaveBeenCalled();
    expect(mocks.text).not.toHaveBeenCalled();
  });
  it("keeps a failed provider call within its original reservation without saving partial content", async () => {
    mocks.structured.mockRejectedValue(new Error("Provider unavailable"));
    expect((await POST(request())).status).toBe(500);
    expect(mocks.usage).toHaveBeenCalledOnce();
    expect(mocks.structured).toHaveBeenCalledOnce();
    expect(mocks.persist).not.toHaveBeenCalled();
  });
  it.each([{ data: null, error: { code: "write_failed" } }, { data: null, error: null }, { data: "wrong-quiz-id", error: null }])("does not report saved before the atomic transaction confirms this quiz: %j", async result => {
    mocks.persist.mockResolvedValue(result);
    const response = await POST(request());
    expect(response.status).toBe(500);
    expect(await response.json()).not.toHaveProperty("persistenceStatus");
    expect(mocks.persist).toHaveBeenCalledOnce();
    expect(mocks.usage).toHaveBeenCalledOnce();
  });
});
