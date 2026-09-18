import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  generateText: vi.fn(),
  generateJSON: vi.fn(),
  chat: vi.fn(),
}));

vi.mock("@/lib/auth/require-auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/lib/payments/server", () => ({
  createPaymentServiceClient: () => ({ from: mocks.from, rpc: mocks.rpc }),
}));
vi.mock("@/lib/rag/chain", () => ({ ragChatStream: mocks.chat }));
vi.mock("@/lib/rag/retriever", () => ({
  retrieveRelevantChunks: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/lib/ai", () => ({
  getProvider: () => ({ generateText: mocks.generateText, generateJSON: mocks.generateJSON }),
}));
vi.mock("@/lib/subjects", () => ({
  resolveSubjectId: vi.fn().mockResolvedValue(null),
}));

import { POST as chat } from "@/app/api/chat/route";
import { POST as quiz } from "@/app/api/quiz/generate/route";
import { POST as guide } from "@/app/api/guide/generate/route";

const id = "00000000-0000-4000-8000-000000000001";
const handlers = [
  {
    feature: "chat",
    handler: chat,
    body: { message: "Explain Newton's second law", sessionId: id },
  },
  { feature: "quiz", handler: quiz, body: { subjectId: "physics", count: 1 } },
  {
    feature: "guide",
    handler: guide,
    body: { subjectId: "physics", topic: "Newton's second law" },
  },
];

function request(body: unknown) {
  return new NextRequest("http://localhost/api/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  // Each study route must consult the effective subscription allowance.
  mocks.rpc.mockImplementation(async (name: string, args: { p_quiz_id?: string }) => ({
    data: name === "quiz_persist_generated"
      ? args.p_quiz_id
      : [{ allowed: true, remaining: 9, daily_limit: 10 }],
    error: null,
  }));
  mocks.from.mockImplementation((table: string) => {
    const result = {
      data: table === "quiz_questions" ? [{ id, order_num: 1 }] : { id },
      error: null,
    };
    const query = {
      insert: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue(result),
      then: (resolve: (value: typeof result) => unknown) =>
        Promise.resolve(result).then(resolve),
    };
    return query;
  });
  mocks.requireAuth.mockResolvedValue({
    user: { id },
    supabase: { from: mocks.from, rpc: mocks.rpc },
  });
  mocks.chat.mockImplementation(async () => ({
    sources: [],
    stream: (async function* () {
      yield { text: () => "Force equals mass times acceleration." };
    })(),
  }));
  mocks.generateJSON.mockResolvedValue(
    [
      {
        type: "mcq",
        question: "What is the SI unit of force?",
        options: { A: "Newton", B: "Joule", C: "Watt", D: "Metre" },
        correctAnswer: "A",
        explanation: "Force is measured in newtons.",
      },
    ],
  );
});

describe("chat ownership and streaming failures", () => {
  it("rejects another user's session before consuming allowance", async () => {
    const eq = vi.fn().mockReturnThis();
    mocks.from.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq,
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
    });
    expect(
      (await chat(request({ message: "Hello", sessionId: id }))).status,
    ).toBe(404);
    expect(eq).toHaveBeenCalledWith("user_id", id);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.chat).not.toHaveBeenCalled();
  });
  it("reports a failed stream without marking it complete or saving a partial reply", async () => {
    mocks.chat.mockResolvedValue({
      sources: [],
      stream: (async function* () {
        yield { text: () => "Partial" };
        throw new Error("Provider disconnected");
      })(),
    });
    const response = await chat(request({ message: "Hello", sessionId: id }));
    const body = await response.text();
    expect(body).toContain('"type":"error"');
    expect(body).not.toContain('"type":"done"');
    expect(mocks.from).not.toHaveBeenCalledWith("chat_messages");
  });
});

describe.each(handlers)(
  "$feature subscription allowance",
  ({ feature, handler, body }) => {
    it("generates and saves while the current plan allows it", async () => {
      if (feature === "guide")
        mocks.generateText.mockResolvedValue("# Newton's second law\nF = ma");
      for (let i = 0; i < 7; i++) {
        const response = await handler(request(body));
        expect(response.status).toBe(200);
        if (feature === "chat") {
          const stream = await response.text();
          expect(stream).toContain("Force equals mass times acceleration.");
          expect(stream).toContain('"type":"persist","success":true');
        } else {
          const result = await response.json();
          expect(result.persistenceStatus).toBe("saved");
          expect(
            feature === "quiz"
              ? result.questions.length
              : result.content.length,
          ).toBeGreaterThan(0);
        }
      }
      expect(mocks.rpc).toHaveBeenCalledWith(
        feature === "quiz"
          ? "reserve_quiz_generation"
          : "check_and_increment_usage",
        feature === "quiz"
          ? { p_user_id: id, p_quiz_id: expect.any(String) }
          : { p_user_id: id, p_feature: feature },
      );
      if (feature === "quiz") {
        expect(mocks.rpc.mock.calls.filter(([name]) => name === "quiz_persist_generated")).toHaveLength(7);
        expect(mocks.rpc.mock.calls.filter(([name]) => name === "reserve_quiz_generation")).toHaveLength(7);
        expect(mocks.generateJSON).toHaveBeenCalledTimes(7);
        expect(mocks.from).not.toHaveBeenCalled();
      } else {
        expect(mocks.from).toHaveBeenCalledWith(feature === "chat" ? "chat_messages" : "study_guides");
      }
    });

    it("stops before AI work when the daily allowance is exhausted", async () => {
      mocks.rpc.mockResolvedValue({
        data: [{ allowed: false, remaining: 0, daily_limit: 2 }],
        error: null,
      });
      const response = await handler(request(body));
      expect(response.status).toBe(429);
      expect(await response.json()).toMatchObject({
        error: "daily_limit_reached",
      });
      if (feature === "chat")
        expect(mocks.from).toHaveBeenCalledWith("chat_sessions");
      else expect(mocks.from).not.toHaveBeenCalled();
      expect(mocks.generateText).not.toHaveBeenCalled();
      expect(mocks.generateJSON).not.toHaveBeenCalled();
      expect(mocks.chat).not.toHaveBeenCalled();
    });

    it("does not generate when subscription verification is unavailable", async () => {
      mocks.rpc.mockResolvedValue({ data: null, error: { code: "offline" } });
      expect((await handler(request(body))).status).toBe(503);
      expect(mocks.generateText).not.toHaveBeenCalled();
      expect(mocks.generateJSON).not.toHaveBeenCalled();
      expect(mocks.chat).not.toHaveBeenCalled();
    });

    it("still requires authentication", async () => {
      mocks.requireAuth.mockResolvedValue({
        error: new Response("Unauthorized", { status: 401 }),
      });
      expect((await handler(request(body))).status).toBe(401);
      expect(mocks.from).not.toHaveBeenCalled();
      expect(mocks.generateText).not.toHaveBeenCalled();
      expect(mocks.generateJSON).not.toHaveBeenCalled();
      expect(mocks.chat).not.toHaveBeenCalled();
    });

    it("still rejects invalid input before generating or saving", async () => {
      expect((await handler(request({}))).status).toBe(400);
      expect(mocks.from).not.toHaveBeenCalled();
      expect(mocks.generateText).not.toHaveBeenCalled();
      expect(mocks.generateJSON).not.toHaveBeenCalled();
      expect(mocks.chat).not.toHaveBeenCalled();
    });
  },
);
