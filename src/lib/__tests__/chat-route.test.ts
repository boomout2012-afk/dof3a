import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), usage: vi.fn(), rag: vi.fn(), subject: vi.fn() }));
vi.mock("@/lib/auth/require-auth", () => ({ requireAuth: mocks.auth }));
vi.mock("@/lib/usage", () => ({ checkUsage: mocks.usage, usageUnavailableResponse: () => Response.json({ error: "usage_unavailable" }, { status: 503 }) }));
vi.mock("@/lib/rag/chain", () => ({ ragChatStream: mocks.rag }));
vi.mock("@/lib/subjects", () => ({ resolveSubjectId: mocks.subject }));
import { POST } from "@/app/api/chat/route";
import { readStreamEvents } from "@/lib/stream-events";

const SESSION_ID = "11111111-1111-4111-8111-111111111111";
function request() {
  return new NextRequest("https://dof3a.example/api/chat", { method: "POST", body: JSON.stringify({ message: "Explain photosynthesis", sessionId: SESSION_ID }) });
}
function database(owned = true) {
  const insert = vi.fn().mockResolvedValue({ error: null });
  const query = {
    select: vi.fn(() => query), eq: vi.fn(() => query), update: vi.fn(() => query),
    single: vi.fn().mockResolvedValue({ data: owned ? { id: SESSION_ID } : null, error: null }),
    then: (resolve: (value: { error: null }) => unknown) => Promise.resolve({ error: null }).then(resolve),
  };
  const db = { from: vi.fn((table: string) => table === "chat_messages" ? { insert } : query) };
  mocks.auth.mockResolvedValue({ user: { id: "student" }, supabase: db, error: null });
  return { insert, query, db };
}
async function events(response: Response) {
  const result = [];
  for await (const event of readStreamEvents<Record<string, unknown>>(response.body!)) result.push(event);
  return result;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.usage.mockResolvedValue({ allowed: true, dailyLimit: 10, remaining: 9 });
  mocks.rag.mockResolvedValue({ sources: [], stream: (async function* () { yield { text: () => "Complete answer" }; })() });
});

describe("chat API completion and allowance boundaries", () => {
  it("requires authentication before database or AI work", async () => {
    mocks.auth.mockResolvedValue({ error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) });
    expect((await POST(request())).status).toBe(401);
    expect(mocks.usage).not.toHaveBeenCalled();
    expect(mocks.rag).not.toHaveBeenCalled();
  });
  it("checks session ownership before consuming an allowance", async () => {
    const db = database(false);
    expect((await POST(request())).status).toBe(404);
    expect(db.query.eq).toHaveBeenCalledWith("user_id", "student");
    expect(mocks.usage).not.toHaveBeenCalled();
    expect(mocks.rag).not.toHaveBeenCalled();
  });
  it("does not start generation when usage accounting is unavailable", async () => {
    database();
    mocks.usage.mockResolvedValue({ unavailable: true, allowed: false });
    expect((await POST(request())).status).toBe(503);
    expect(mocks.rag).not.toHaveBeenCalled();
  });
  it("persists the message pair before reporting successful completion", async () => {
    const db = database();
    const result = await events(await POST(request()));
    expect(db.insert).toHaveBeenCalledOnce();
    expect(db.insert).toHaveBeenCalledWith([
      expect.objectContaining({ session_id: SESSION_ID, role: "user", content: "Explain photosynthesis" }),
      expect.objectContaining({ session_id: SESSION_ID, role: "assistant", content: "Complete answer" }),
    ]);
    expect(result.slice(-2)).toEqual([{ type: "persist", success: true }, { type: "done" }]);
  });
  it("does not persist or report completion when the provider fails after partial text", async () => {
    const db = database();
    mocks.rag.mockResolvedValue({ sources: [], stream: (async function* () {
      yield { text: () => "Partial answer" };
      throw new Error("Provider stream incomplete");
    })() });
    const result = await events(await POST(request()));
    expect(result).toContainEqual({ type: "text", text: "Partial answer" });
    expect(result.at(-1)).toMatchObject({ type: "error" });
    expect(result.some(event => event.type === "done")).toBe(false);
    expect(db.insert).not.toHaveBeenCalled();
  });
});

describe("chat subject detection options", () => {
  function withProfile(profile: () => Promise<{ data: unknown; error: unknown }>) {
    const { db } = database();
    const base = db.from.getMockImplementation()!;
    const profiles = { select: () => ({ eq: () => ({ maybeSingle: profile }) }) };
    db.from.mockImplementation(((table: string) => table === "profiles" ? profiles : base(table)) as typeof base);
  }

  it("offers the planner only the subjects on the student's track", async () => {
    withProfile(async () => ({ data: { academic_path: "arts" }, error: null }));
    await events(await POST(request()));
    const slugs = (mocks.rag.mock.calls[0][3].subjectOptions as { slug: string }[]).map((o) => o.slug);
    expect(slugs).toContain("math_basic");
    expect(slugs).toContain("french");
    expect(slugs).not.toContain("physics");
  });

  it("still answers when the profile cannot be read", async () => {
    withProfile(async () => { throw new Error("db down"); });
    const result = await events(await POST(request()));
    expect(mocks.rag.mock.calls[0][3].subjectOptions).toBeUndefined();
    expect(result).toContainEqual({ type: "text", text: "Complete answer" });
  });
});
