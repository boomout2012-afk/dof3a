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
  it.each(["/api/quiz/history?pending=true", "/api/quiz/saved-id", "/api/usage"])("keeps review status reads out of the AI generation budget: %s", async path => {
    await middleware(new NextRequest("http://localhost" + path));
    expect(mocks.limit).toHaveBeenCalledWith("unknown:study-read", { windowMs: 60000, maxRequests: 120 });
  });
  it("gives saved-review polling its own bounded budget", async () => {
    await middleware(new NextRequest("http://localhost/api/quiz/submit", { method: "POST" }));
    expect(mocks.limit).toHaveBeenCalledWith("unknown:quiz-review", { windowMs: 60000, maxRequests: 120 });
  });
  it("keeps new AI generations at the existing rate limit", async () => {
    await middleware(new NextRequest("http://localhost/api/quiz/generate", { method: "POST" }));
    expect(mocks.limit).toHaveBeenCalledWith("unknown:study", { windowMs: 60000, maxRequests: 20 });
  });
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
    mocks.client.mockImplementation((_url, _key, options) => ({ auth: { getClaims: mocks.claims, getUser: async () => {
      options.cookies.setAll([{ name: "refreshed-session", value: "synthetic", options: { httpOnly: true } }]);
      return { data: { user: { id: "student-id" } }, error: null };
    } } }));
    const response = await middleware(new NextRequest("http://localhost/auth/login"));
    expect(response.headers.get("location")).toContain("/auth/resolve");
    expect(response.cookies.get("refreshed-session")?.value).toBe("synthetic");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.claims).not.toHaveBeenCalled();
  });
  it.each(["/auth/login", "/auth/signup"])("keeps %s accessible when locally valid claims no longer resolve to a user", async (path) => {
    mocks.user.mockResolvedValue({ data: { user: null }, error: null });
    const response = await middleware(new NextRequest("http://localhost" + path));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(mocks.user).toHaveBeenCalledOnce();
    expect(mocks.claims).not.toHaveBeenCalled();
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
  it("leaves the resolver's live verification to the resolver handler", async () => {
    expect((await middleware(new NextRequest("http://localhost/auth/resolve?next=/admin/payments"))).status).toBe(200);
    expect(mocks.client).not.toHaveBeenCalled();
    expect(mocks.claims).not.toHaveBeenCalled();
    expect(mocks.user).not.toHaveBeenCalled();
  });
  it("places password POSTs in the auth rate bucket before skipping middleware auth", async () => {
    const response = await middleware(new NextRequest("http://localhost/api/auth/login", { method: "POST", headers: { "x-forwarded-for": "192.0.2.25" } }));
    expect(response.status).toBe(200);
    expect(mocks.limit).toHaveBeenCalledWith("192.0.2.25:password-login", { windowMs: 900000, maxRequests: 10 });
    expect(mocks.client).not.toHaveBeenCalled();
  });
  it("blocks rate-limited password POSTs before calling authentication", async () => {
    mocks.limit.mockResolvedValue({ limited: true, retryAfter: 123 });
    const response = await middleware(new NextRequest("http://localhost/api/auth/login", { method: "POST" }));
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("123");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.client).not.toHaveBeenCalled();
  });
  it.each(["/api/auth/login", "/api/chat", "/api/quiz/grade", "/api/guide/generate"])(
    "returns a retryable failure before processing %s if the shared store is unavailable", async path => {
      mocks.limit.mockRejectedValue(new Error("temporarily unavailable"));
      const response = await middleware(new NextRequest("http://localhost" + path, { method: "POST" }));
      expect(response.status).toBe(503);
      expect(response.headers.get("retry-after")).toBe("5");
      expect(mocks.client).not.toHaveBeenCalled();
    },
  );
  it.each(["/auth/login", "/auth/signup"])("does not count page navigation or prefetch to %s as a password attempt", async path => {
    await middleware(new NextRequest("http://localhost"+path,{headers:{"next-router-prefetch":"1"}}));
    expect(mocks.limit).not.toHaveBeenCalled();
  });
  it("keeps the callback rate bucket separate from password attempts", async () => {
    await middleware(new NextRequest("http://localhost/auth/callback?code=synthetic",{headers:{"x-forwarded-for":"192.0.2.25"}}));
    expect(mocks.limit).toHaveBeenCalledWith("192.0.2.25:auth",{windowMs:900000,maxRequests:10});
  });
});
