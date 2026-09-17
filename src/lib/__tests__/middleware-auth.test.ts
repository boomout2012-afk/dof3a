import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const mocks = vi.hoisted(() => ({ claims: vi.fn(), client: vi.fn(), limit: vi.fn() }));
vi.mock("@supabase/ssr", () => ({ createServerClient: mocks.client }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mocks.limit }));
import { middleware } from "@/middleware";
beforeEach(() => {
  vi.resetAllMocks();
  mocks.limit.mockReturnValue({ limited: false });
  mocks.claims.mockResolvedValue({ data: { claims: { sub: "student-id" } }, error: null });
  mocks.client.mockReturnValue({ auth: { getClaims: mocks.claims } });
});
describe("verified navigation sessions", () => {
  it("uses verified claims for page navigation", async () => {
    expect((await middleware(new NextRequest("http://localhost/quiz"))).status).toBe(200);
    expect(mocks.claims).toHaveBeenCalledOnce();
  });
  it.each(["/quiz", "/settings", "/onboarding", "/admin/students"])("redirects unverifiable sessions on %s", async (path) => {
    mocks.claims.mockResolvedValue({ data: null, error: { message: "invalid signature" } });
    const response = await middleware(new NextRequest("http://localhost" + path));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth/login");
  });
  it("leaves API verification to its handler without a duplicate auth request", async () => {
    expect((await middleware(new NextRequest("http://localhost/api/admin/payments"))).status).toBe(200);
    expect(mocks.claims).not.toHaveBeenCalled();
    expect(mocks.limit).toHaveBeenCalledOnce();
  });
  it("preserves rate limiting before the API fast path", async () => {
    mocks.limit.mockReturnValue({ limited: true, retryAfter: 20 });
    expect((await middleware(new NextRequest("http://localhost/api/quiz/generate"))).status).toBe(429);
    expect(mocks.claims).not.toHaveBeenCalled();
  });
  it("carries refreshed cookies through the signed-in login redirect", async () => {
    mocks.client.mockImplementation((_url, _key, options) => ({ auth: { getClaims: async () => {
      options.cookies.setAll([{ name: "refreshed-session", value: "synthetic", options: { httpOnly: true } }]);
      return { data: { claims: { sub: "student-id" } }, error: null };
    } } }));
    const response = await middleware(new NextRequest("http://localhost/auth/login"));
    expect(response.headers.get("location")).toContain("/auth/resolve");
    expect(response.cookies.get("refreshed-session")?.value).toBe("synthetic");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
