import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), auth: vi.fn() }));
vi.mock("@/lib/auth/require-auth", () => ({ requireAuth: mocks.auth }));
vi.mock("@/lib/payments/server", () => ({ createPaymentServiceClient: () => ({ rpc: mocks.rpc }) }));
vi.mock("@/lib/rag/retriever", () => ({ retrieveRelevantChunks: vi.fn().mockResolvedValue([]) }));
vi.mock("@/lib/subjects", () => ({ resolveSubjectId: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/ai", async () => {
  const { GeminiProvider } = await import("@/lib/ai/gemini");
  return { getProvider: () => new GeminiProvider() };
});

import { POST as guide } from "@/app/api/guide/generate/route";
import { POST as quiz } from "@/app/api/quiz/generate/route";

const owner = "00000000-0000-4000-8000-000000000001";
const cases = [
  { name: "guide", handler: guide, body: { subjectId: "biology", topic: "البناء الضوئي" }, output: "# البناء الضوئي\nتحول النباتات الضوء إلى طاقة كيميائية." },
  { name: "quiz", handler: quiz, body: { subjectId: "biology", count: 1 }, output: JSON.stringify([
    { type: "mcq", question: "أي عضية تقوم بالبناء الضوئي؟", options: { A: "البلاستيدة الخضراء", B: "النواة", C: "الريبوسوم", D: "جهاز جولجي" }, correctAnswer: "A", explanation: "تحتوي البلاستيدة على الكلوروفيل." },
  ]) },
];

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("GEMINI_API_KEY", "synthetic-key");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.rpc.mockReset().mockImplementation(async (name, args) => ({
    data: name === "quiz_persist_generated" ? args.p_quiz_id : [{ allowed: true, remaining: 4, daily_limit: 5 }],
    error: null,
  }));
  mocks.from.mockReset().mockImplementation(() => {
    const result = { data: { id: owner, total_guides: 0 }, error: null };
    return {
      insert: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue(result),
      then: (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve),
    };
  });
  mocks.auth.mockResolvedValue({ user: { id: owner }, supabase: { from: mocks.from, rpc: mocks.rpc } });
});
afterEach(() => {
  vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs();
});

describe.each(cases)("$name recovery and persistence", ({ name, handler, body, output }) => {
  const request = () => new NextRequest("http://localhost/api/generate", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });

  it("charges once and saves once when the first provider attempt returns empty", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ candidates: [] }))
      .mockResolvedValueOnce(Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: output }] } }] }));
    vi.stubGlobal("fetch", fetch);
    const result = handler(request());
    await vi.runAllTimersAsync();
    const response = await result;
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ persistenceStatus: "saved" });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(mocks.rpc.mock.calls.filter(([rpc]) => rpc === (name === "quiz" ? "reserve_quiz_generation" : "check_and_increment_usage"))).toHaveLength(1);
    if (name === "quiz") expect(mocks.rpc.mock.calls.filter(([rpc]) => rpc === "quiz_persist_generated")).toHaveLength(1);
    else expect(mocks.from.mock.calls.filter(([table]) => table === "study_guides")).toHaveLength(1);
  });

  it("does not persist an empty result when provider recovery is exhausted", async () => {
    const fetch = vi.fn().mockImplementation(async () => Response.json({ candidates: [] }));
    vi.stubGlobal("fetch", fetch);
    const result = handler(request());
    await vi.runAllTimersAsync();
    expect((await result).status).toBe(500);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(mocks.rpc.mock.calls.filter(([rpc]) => rpc === "quiz_persist_generated")).toHaveLength(0);
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
});
