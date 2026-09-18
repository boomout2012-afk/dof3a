import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const mocks = vi.hoisted(() => ({ claims: vi.fn(), user: vi.fn(), client: vi.fn(), limit: vi.fn() }));
vi.mock("@supabase/ssr", () => ({ createServerClient: mocks.client }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mocks.limit }));
import { middleware } from "@/middleware";
beforeEach(() => {
  vi.resetAllMocks();
  mocks.limit.mockReturnValue({ limited: false });
  mocks.claims.mockResolvedValue({ data: { claims: { sub: "student-id" } }, error: null });
  mocks.user.mockResolvedValue({ data: { user: { id: "student-id" } }, error: null });
  mocks.client.mockReturnValue({ auth: { getClaims: mocks.claims, getUser: mocks.user } });
});
describe("verified navigation sessions", () => {
  it("uses verified claims for page navigation", async () => {
    expect((await middleware(new NextRequest("http://localhost/quiz"))).status).toBe(200);
    expect(mocks.claims).toHaveBeenCalledOnce();
    expect(mocks.user).not.toHaveBeenCalled();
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
    }, getUser: mocks.user } }));
    const response = await middleware(new NextRequest("http://localhost/auth/login"));
    expect(response.headers.get("location")).toContain("/auth/resolve");
    expect(response.cookies.get("refreshed-session")?.value).toBe("synthetic");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it.each(["/auth/login", "/auth/signup"])("keeps %s accessible when locally valid claims no longer resolve to a user", async (path) => {
    mocks.user.mockResolvedValue({ data: { user: null }, error: null });
    const response = await middleware(new NextRequest("http://localhost" + path));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(mocks.user).toHaveBeenCalledOnce();
  });
  it("does not bounce a stale cookie back to auth resolution during an auth service error", async () => {
    mocks.client.mockImplementation((_url, _key, options) => ({ auth: { getClaims: mocks.claims, getUser: async () => {
      options.cookies.setAll([{ name: "refreshed-session", value: "synthetic", options: { httpOnly: true } }]);
      return { data: { user: null }, error: { status: 503, message: "temporary failure" } };
    } } }));
    const response = await middleware(new NextRequest("http://localhost/auth/login?next=/admin/payments"));
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.cookies.get("refreshed-session")?.value).toBe("synthetic");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("allows signing in again if user verification throws a network error", async () => {
    mocks.user.mockRejectedValue(new Error("network unavailable"));
    const response = await middleware(new NextRequest("http://localhost/auth/login"));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });
});
