import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  role: vi.fn(),
  from: vi.fn(),
  getUser: vi.fn(),
}));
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
import { GET as progress } from "@/app/api/progress/route";
import { GET as guides } from "@/app/api/guides/route";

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
});
