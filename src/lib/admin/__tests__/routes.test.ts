import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  role: vi.fn(),
  legacy: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/require-auth", () => ({ requireAuth: mocks.auth }));
vi.mock("@/lib/payments/server", () => ({
  createPaymentServiceClient: () => ({
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: table === "admin_memberships" ? mocks.role : mocks.legacy }) }),
    }),
  }),
  PaymentError: class extends Error {
    status: number;
    constructor(message: string, status = 400) {
      super(message);
      this.status = status;
    }
  },
  assertSameOrigin: (r: NextRequest) => {
    if (r.headers.get("origin") !== new URL(r.url).origin)
      throw new Error("invalid_origin");
  },
}));
import { adminRoute, getAdminRole } from "../server";
beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "staff" }, error: null });
  mocks.role.mockResolvedValue({ data: { role: "payments" }, error: null });
  mocks.legacy.mockResolvedValue({ data: null, error: null });
});
describe("admin API authorization", () => {
  it("returns 401 for signed-out requests", async () => {
    mocks.auth.mockResolvedValue({ error: true });
    const work = vi.fn();
    expect(
      (
        await adminRoute(
          new NextRequest("http://localhost/api/admin/workspace/audit"),
          "audit",
          work,
        )
      ).status,
    ).toBe(401);
    expect(work).not.toHaveBeenCalled();
  });
  it("prevents payment staff from reading the general admin log", async () => {
    const work = vi.fn();
    expect(
      (
        await adminRoute(
          new NextRequest("http://localhost/api/admin/workspace/audit"),
          "audit",
          work,
        )
      ).status,
    ).toBe(403);
    expect(work).not.toHaveBeenCalled();
  });
  it("rejects the removed content role", async () => {
    mocks.role.mockResolvedValue({ data: { role: "content" }, error: null });
    const work = vi.fn();
    expect(
      (
        await adminRoute(
          new NextRequest("http://localhost/api/admin/workspace/students"),
          "students",
          work,
        )
      ).status,
    ).toBe(403);
    expect(work).not.toHaveBeenCalled();
  });
  it("permits owner audit requests and disables response caching", async () => {
    mocks.role.mockResolvedValue({ data: { role: "owner" }, error: null });
    const res = await adminRoute(
      new NextRequest("http://localhost/api/admin/workspace/audit"),
      "audit",
      async () => ({ ok: true }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
  });
  it("does not perform mutations from another origin", async () => {
    const work = vi.fn();
    const res = await adminRoute(
      new NextRequest("http://localhost/api/admin/workspace/audit", {
        method: "POST",
        headers: { origin: "https://other.example" },
      }),
      "audit",
      work,
    );
    expect(res.status).not.toBe(200);
    expect(work).not.toHaveBeenCalled();
  });
  it("does not infer ownership from an old payment-admin entry", async () => {
    mocks.role.mockResolvedValue({ data: null, error: { code: "PGRST205" } });
    mocks.legacy.mockResolvedValue({ data: { user_id: "staff" }, error: null });
    const db = {
      from: (table: string) => ({
        select: () => ({ eq: () => ({ maybeSingle: table === "admin_memberships" ? mocks.role : mocks.legacy }) }),
      }),
    };
    expect(await getAdminRole(db as never, "staff")).toBe("payments");
  });
  it("does not query legacy roles for ordinary students or revoked staff", async () => {
    mocks.role.mockResolvedValue({ data: null, error: null });
    mocks.legacy.mockResolvedValue({ data: { user_id: "staff" }, error: null });
    const db = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.role }) }) }) };
    expect(await getAdminRole(db as never, "student")).toBeNull();
    expect(mocks.legacy).not.toHaveBeenCalled();
  });
});
