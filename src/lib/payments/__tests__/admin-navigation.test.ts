import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const auth = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth }) }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: () => ({ limited: false }) }));

import { middleware } from "@/middleware";
import { getAdminPaymentSection, getAdminPaymentUrl, getPaymentLoginDestination } from "@/lib/payments/admin-navigation";

const ORIGIN = "https://dof3a.example";
const sections = ["orders", "statements", "settings", "audit"] as const;

beforeEach(() => { auth.getUser.mockResolvedValue({ data: { user: null } }); });

describe("payment admin navigation", () => {
  it.each(sections)("preserves the %s section in canonical internal URLs", (section) => {
    expect(getAdminPaymentSection(section)).toBe(section);
    expect(getAdminPaymentUrl(section)).toBe(`/admin/payments?section=${section}`);
    expect(getPaymentLoginDestination("/admin/payments", section)).toBe(`/admin/payments?section=${section}`);
  });

  it.each([undefined, null, "", "unknown", "Settings", "settings&next=https://outside.example", "//outside.example", "../settings"])("defaults unsupported section %s to orders", (section) => {
    expect(getAdminPaymentSection(section)).toBe("orders");
    expect(getAdminPaymentUrl(section)).toBe("/admin/payments?section=orders");
  });

  it.each([
    null, "", "https://outside.example", "//outside.example", "javascript:alert(1)",
    "/admin/payments/", "/admin/payments?section=settings", "/admin/payments/../other", "/dashboard",
  ])("ignores an unapproved next destination %s", (next) => {
    expect(getPaymentLoginDestination(next, "settings")).toBe("/dashboard");
  });
});

describe("payment admin login redirects", () => {
  it.each(sections)("preserves %s across unauthenticated access and authenticated login redirect", async (section) => {
    const anonymous = await middleware(new NextRequest(`${ORIGIN}/admin/payments?section=${section}`));
    const login = new URL(anonymous.headers.get("location")!);
    expect(login.origin).toBe(ORIGIN);
    expect(login.pathname).toBe("/auth/login");
    expect(login.searchParams.get("next")).toBe("/admin/payments");
    expect(login.searchParams.get("section")).toBe(section);
    auth.getUser.mockResolvedValue({ data: { user: { id: "synthetic-admin" } } });
    const authenticated = await middleware(new NextRequest(login));
    expect(authenticated.headers.get("location")).toBe(`${ORIGIN}/admin/payments?section=${section}`);
  });

  it("normalizes an unknown section before login and again for direct login links", async () => {
    const anonymous = await middleware(new NextRequest(`${ORIGIN}/admin/payments?section=unknown`));
    expect(new URL(anonymous.headers.get("location")!).searchParams.get("section")).toBe("orders");
    auth.getUser.mockResolvedValue({ data: { user: { id: "synthetic-admin" } } });
    const authenticated = await middleware(new NextRequest(`${ORIGIN}/auth/login?next=%2Fadmin%2Fpayments&section=unknown`));
    expect(authenticated.headers.get("location")).toBe(`${ORIGIN}/admin/payments?section=orders`);
  });

  it("keeps ordinary student login on the dashboard even if admin query parameters were supplied to a student route", async () => {
    const anonymous = await middleware(new NextRequest(`${ORIGIN}/dashboard?next=%2Fadmin%2Fpayments&section=settings`));
    const login = new URL(anonymous.headers.get("location")!);
    expect(login.searchParams.has("next")).toBe(false);
    expect(login.searchParams.has("section")).toBe(false);
    auth.getUser.mockResolvedValue({ data: { user: { id: "synthetic-student" } } });
    const authenticated = await middleware(new NextRequest(login));
    expect(authenticated.headers.get("location")).toBe(`${ORIGIN}/dashboard`);
  });

  it.each(["https://outside.example", "//outside.example", "/admin/payments?section=settings"])("never follows arbitrary next=%s in middleware", async (next) => {
    auth.getUser.mockResolvedValue({ data: { user: { id: "synthetic-user" } } });
    const response = await middleware(new NextRequest(`${ORIGIN}/auth/login?${new URLSearchParams({ next, section: "audit" })}`));
    expect(response.headers.get("location")).toBe(`${ORIGIN}/dashboard`);
  });

  it("does not change the existing signup destination", async () => {
    auth.getUser.mockResolvedValue({ data: { user: { id: "synthetic-user" } } });
    const response = await middleware(new NextRequest(`${ORIGIN}/auth/signup?next=%2Fadmin%2Fpayments&section=settings`));
    expect(response.headers.get("location")).toBe(`${ORIGIN}/dashboard`);
  });
});
