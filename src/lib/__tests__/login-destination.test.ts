import { describe, expect, it } from "vitest";
import { isLoginDestination, loginDestination } from "@/lib/auth/login-destination";

describe("shared login destination", () => {
  it("preserves the fixed subscription checkout destination for students", () => {
    expect(loginDestination(null, "/billing")).toBe("/billing");
    expect(isLoginDestination("/billing")).toBe(true);
    expect(loginDestination("owner", "/billing")).toBe("/admin");
  });
  it("chooses the user's current workspace without accepting a supplied role", () => {
    expect(loginDestination(null)).toBe("/dashboard");
    expect(loginDestination("owner")).toBe("/admin");
    expect(loginDestination("payments")).toBe("/admin");
    expect(loginDestination(null, "/admin/payments", "settings")).toBe("/dashboard");
    expect(loginDestination("payments", "/admin/audit")).toBe("/admin");
    expect(loginDestination("owner", "/admin/audit")).toBe("/admin/audit");
  });
  it("preserves only allowed payment sections", () => {
    expect(loginDestination("owner", "/admin/payments", "settings")).toBe("/admin/payments?section=settings");
    expect(loginDestination("payments", "/admin/payments", "statements")).toBe("/admin/payments?section=statements");
    expect(loginDestination("owner", "/admin/payments", "https://evil.example")).toBe("/admin/payments?section=orders");
  });
  it.each(["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "/admin/../private", "/admin/payments?section=settings", "/admin/audit/extra", "/dashboard?next=//evil.example"])("rejects arbitrary next path %s", next => {
    expect(loginDestination("owner", next)).toBe("/admin");
    expect(loginDestination(null, next)).toBe("/dashboard");
  });
  it.each(["/dashboard", "/admin", "/admin/account", "/admin/payments?section=orders", "/admin/payments?section=settings"])("allows an actual server destination %s", value => {
    expect(isLoginDestination(value)).toBe(true);
  });
  it.each([null, {}, "//evil.example", "https://evil.example", "javascript:alert(1)", "/admin/payments?section=settings&next=//evil.example", "/admin/payments?section=untrusted"])("rejects unsafe server response %s", value => {
    expect(isLoginDestination(value)).toBe(false);
  });
});
