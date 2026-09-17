import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  generateText: vi.fn(),
  chat: vi.fn(),
}));

vi.mock("@/lib/auth/require-auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/lib/rag/chain", () => ({ ragChatStream: mocks.chat }));
vi.mock("@/lib/rag/retriever", () => ({
  retrieveRelevantChunks: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/lib/ai", () => ({
  getProvider: () => ({ generateText: mocks.generateText }),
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
  // Even an exhausted legacy database quota must not block study tools.
  mocks.rpc.mockResolvedValue({
    data: [{ allowed: false, remaining: 0, daily_limit: 2 }],
    error: null,
  });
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
  mocks.generateText.mockResolvedValue(
    JSON.stringify([
      {
        type: "mcq",
        question: "What is the SI unit of force?",
        options: { A: "Newton", B: "Joule", C: "Watt", D: "Metre" },
        correctAnswer: "A",
        explanation: "Force is measured in newtons.",
      },
    ]),
  );
});

describe.each(handlers)(
  "$feature without daily quotas",
  ({ feature, handler, body }) => {
    it("continues generating and saving after the former daily quota", async () => {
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
      expect(mocks.rpc).not.toHaveBeenCalled();
      expect(mocks.from).toHaveBeenCalledWith(
        feature === "chat"
          ? "chat_messages"
          : feature === "quiz"
            ? "quizzes"
            : "study_guides",
      );
    });

    it("still requires authentication", async () => {
      mocks.requireAuth.mockResolvedValue({
        error: new Response("Unauthorized", { status: 401 }),
      });
      expect((await handler(request(body))).status).toBe(401);
      expect(mocks.from).not.toHaveBeenCalled();
      expect(mocks.generateText).not.toHaveBeenCalled();
      expect(mocks.chat).not.toHaveBeenCalled();
    });

    it("still rejects invalid input before generating or saving", async () => {
      expect((await handler(request({}))).status).toBe(400);
      expect(mocks.from).not.toHaveBeenCalled();
      expect(mocks.generateText).not.toHaveBeenCalled();
      expect(mocks.chat).not.toHaveBeenCalled();
    });
  },
);
