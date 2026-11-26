import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  role: vi.fn(),
  from: vi.fn(),
  getUser: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/require-auth", () => ({ requireAuth: mocks.auth }));
vi.mock("@/lib/admin/server", () => ({ getAdminRole: mocks.role }));
vi.mock("@/lib/payments/server", () => ({
  createPaymentServiceClient: () => ({}),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    from: mocks.from,
    auth: { getUser: mocks.getUser },
  }),
}));
import { GET as profile } from "@/app/api/profile/route";
import { loadAccountIdentity } from "@/lib/profile/server";
import { GET as progress } from "@/app/api/progress/route";
import { GET as guides } from "@/app/api/guides/route";
import { GET as guideDetail } from "@/app/api/guides/[guideId]/route";
import { GET as history } from "@/app/api/quiz/history/route";

const user = { id: "student-id", user_metadata: { full_name: "Student" } };
let result: { data: unknown; error: unknown };
const select = vi.fn();
const eq = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  result = { data: [], error: null };
  mocks.role.mockResolvedValue(null);
  mocks.auth.mockResolvedValue({
    user,
    error: null,
    supabase: { from: mocks.from },
  });
  mocks.getUser.mockResolvedValue({ data: { user } });
  mocks.from.mockImplementation(() => {
    const query = {
      select,
      eq,
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      single: vi.fn().mockImplementation(() => Promise.resolve(result)),
      maybeSingle: vi.fn().mockImplementation(() => Promise.resolve(result)),
      then: (resolve: (data: typeof result) => unknown) =>
        Promise.resolve(result).then(resolve),
    };
    select.mockReturnValue(query);
    eq.mockReturnValue(query);
    return query;
  });
});

describe("account reads", () => {
  it("keeps pending and grading exams in the owner's history", async () => {
    result.data = [{ id: "quiz", status: "grading", score: null }];
    const response = await history(new NextRequest("http://localhost/api/quiz/history"));
    expect(await response.json()).toEqual({ quizzes: result.data });
    expect(eq).toHaveBeenCalledWith("user_id", user.id);
    expect(eq).not.toHaveBeenCalledWith("status", "completed");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });
  it("loads only submitted reviews for the background monitor", async () => {
    await history(new NextRequest("http://localhost/api/quiz/history?pending=true"));
    expect(eq).toHaveBeenCalledWith("user_id", user.id);
    expect(eq).toHaveBeenCalledWith("status", "grading");
    expect(select).toHaveBeenCalledWith("id, status");
  });
  it("returns only the authenticated profile with private caching", async () => {
    result.data = { id: user.id, selected_subjects: ["physics"] };
    const response = await profile();
    expect(response.status).toBe(200);
    expect(eq).toHaveBeenCalledWith("id", user.id);
    expect(mocks.role).toHaveBeenCalledWith({}, user.id);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toMatchObject({
      id: user.id,
      role: null,
      profile: result.data,
    });
  });
  it("does not invent a student profile during an outage", async () => {
    result = { data: null, error: { code: "offline" } };
    expect((await profile()).status).toBe(503);
  });
  it("allows an admin without a student profile", async () => {
    result = { data: null, error: null };
    mocks.role.mockResolvedValue("owner");
    expect((await profile()).status).toBe(200);
  });
  it("shares the same identity fields between the server bootstrap and profile endpoint", async () => {
    result.data = { id: user.id, full_name: "Student", academic_path: "sciences", selected_subjects: ["math"], language_preference: "ar" };
    const initial = await loadAccountIdentity();
    expect(initial.status).toBe("ready");
    expect(await (await profile()).json()).toEqual(initial.status === "ready" ? initial.identity : null);
    expect(select).toHaveBeenCalledWith("id, full_name, academic_path, selected_subjects, language_preference");
  });
  it("does not persist an identity across separate requests or account changes", async () => {
    result.data = { id: user.id, selected_subjects: ["math"] };
    await loadAccountIdentity();
    mocks.auth.mockResolvedValue({ user: { ...user, id: "different-user" }, error: null, supabase: { from: mocks.from } });
    result.data = { id: "different-user", selected_subjects: ["math"] };
    const next = await loadAccountIdentity();
    expect(next).toMatchObject({ status: "ready", identity: { id: "different-user" } });
    expect(eq).toHaveBeenLastCalledWith("id", "different-user");
  });
  it("fails closed when membership lookup fails", async () => {
    mocks.role.mockRejectedValue(new Error("membership unavailable"));
    expect(await loadAccountIdentity()).toEqual({ status: "unavailable" });
    expect((await profile()).status).toBe(503);
  });
  it("does not pass malformed metadata names to the preview layout", async () => {
    mocks.auth.mockResolvedValue({ user: { ...user, user_metadata: { full_name: {} } }, error: null, supabase: { from: mocks.from } });
    mocks.role.mockResolvedValue("owner");
    expect(await loadAccountIdentity()).toMatchObject({ status: "ready", identity: { name: "" } });
  });
  it.each([profile, progress])(
    "rejects unauthenticated account reads",
    async (handler) => {
      mocks.auth.mockResolvedValue({
        error: new Response(null, { status: 401 }),
      });
      expect((await handler()).status).toBe(401);
      expect(mocks.from).not.toHaveBeenCalled();
    },
  );
  it("returns an outage instead of fake zero progress", async () => {
    result = { data: null, error: { code: "offline" } };
    expect((await progress()).status).toBe(503);
  });
  it("loads guide metadata without transferring full documents", async () => {
    expect(
      (await guides(new NextRequest("http://localhost/api/guides"))).status,
    ).toBe(200);
    expect(select.mock.calls[0][0]).not.toMatch(/\bcontent\b/);
    expect(eq).toHaveBeenCalledWith("user_id", user.id);
  });
  it("filters a saved guide by its id and the authenticated owner", async () => {
    result.data = { id: "guide-id", content: "Study notes" };
    const response = await guideDetail(
      new NextRequest("http://localhost/api/guides/guide-id"),
      { params: Promise.resolve({ guideId: "guide-id" }) },
    );
    expect(eq).toHaveBeenCalledWith("id", "guide-id");
    expect(eq).toHaveBeenCalledWith("user_id", user.id);
    expect(await response.json()).toEqual({ guide: result.data });
  });
});
