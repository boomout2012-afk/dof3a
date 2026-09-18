import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), from: vi.fn(), update: vi.fn(), eq: vi.fn(), single: vi.fn() }));
vi.mock("@/lib/auth/require-auth", () => ({ requireAuth: mocks.auth }));
import { PATCH } from "@/app/api/profile/study/route";
const request = (body: unknown, origin = "http://localhost") => new NextRequest("http://localhost/api/profile/study", {
  method: "PATCH", headers: { origin, "Content-Type": "application/json" }, body: JSON.stringify(body),
});
beforeEach(() => {
  vi.resetAllMocks();
  const query = { select: vi.fn().mockReturnThis(), eq: mocks.eq, single: mocks.single, update: mocks.update };
  mocks.eq.mockReturnValue(query); mocks.update.mockReturnValue(query); mocks.from.mockReturnValue(query);
  mocks.auth.mockResolvedValue({ user: { id: "verified-student" }, error: null, supabase: { from: mocks.from } });
  mocks.single.mockResolvedValueOnce({ data: { academic_path: "sciences", selected_subjects: ["physics"] }, error: null })
    .mockResolvedValue({ data: { id: "verified-student" }, error: null });
});
describe("student choices endpoint", () => {
  it("rejects a cross-origin mutation before authentication or writes", async () => {
    expect((await PATCH(request({}, "https://untrusted.example"))).status).toBe(403);
    expect(mocks.auth).not.toHaveBeenCalled();
  });
  it("requires a signed-in account", async () => {
    mocks.auth.mockResolvedValue({ error: NextResponse.json({}, { status: 401 }) });
    expect((await PATCH(request({}))).status).toBe(401);
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it.each([
    { academicPath: "arts", selectedSubjects: ["physics", "history"] },
    { academicPath: "sciences", selectedSubjects: ["physics", "history"] },
    { academicPath: "sciences", selectedSubjects: ["chemistry"] },
  ])("rejects a forbidden study change without writing: %j", async body => {
    expect((await PATCH(request(body))).status).toBe(409);
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("deduplicates additions and writes only the authenticated profile", async () => {
    expect((await PATCH(request({ academicPath: "sciences", selectedSubjects: ["physics", "chemistry", "chemistry"] }))).status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith({ academic_path: "sciences", selected_subjects: ["physics", "chemistry"] });
    expect(mocks.eq).toHaveBeenLastCalledWith("id", "verified-student");
  });
  it("does not report success if the database rejects a stale save", async () => {
    mocks.single.mockReset().mockResolvedValueOnce({ data: { academic_path: "sciences", selected_subjects: ["physics"] } })
      .mockResolvedValue({ data: null, error: { code: "23514" } });
    expect((await PATCH(request({ academicPath: "sciences", selectedSubjects: ["physics", "chemistry"] }))).status).toBe(409);
  });
});
