import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ session: vi.fn(), rpc: vi.fn(), from: vi.fn(), payments: vi.fn(), range: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../page-session", () => ({ adminPageSession: mocks.session }));
vi.mock("../server", () => ({ checked: (result: { data: unknown; error?: unknown }) => {
  if (result.error) throw new Error("database unavailable");
  return result.data;
} }));
vi.mock("@/lib/payments/operations", () => ({ getAdminPaymentSummary: mocks.payments }));
import { loadAdminInitialData } from "../initial-data";
beforeEach(() => {
  vi.resetAllMocks();
  mocks.session.mockResolvedValue({ role: "owner", user: { id: "owner-id" }, db: { rpc: mocks.rpc, from: mocks.from } });
  mocks.rpc.mockResolvedValue({ data: { students: 12 } });
  mocks.payments.mockResolvedValue({ orders: [] });
  const query = { select: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), range: mocks.range };
  mocks.from.mockReturnValue(query);
  mocks.range.mockResolvedValue({ data: [], count: 0 });
});
describe("server-loaded admin pages", () => {
  it("loads overview with the verified actor and no second API request", async () => {
    expect(await loadAdminInitialData("overview")).toEqual({ allowed: true, key: "overview", data: { students: 12 } });
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("admin_overview", { p_actor: "owner-id" });
  });
  it("starts the students list at the same filter/page as the client", async () => {
    expect(await loadAdminInitialData("students")).toMatchObject({ key: "students?page=1&search=" });
    expect(mocks.rpc).toHaveBeenCalledWith("admin_students", { p_actor: "owner-id", p_search: "", p_page: 1 });
  });
  it("loads only the requested payment section", async () => {
    expect(await loadAdminInitialData("plans", true)).toMatchObject({ key: "payments:plans" });
    expect(mocks.payments).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ view: "plans", pageSize: 25 }));
  });
  it("paginates the owner's audit log", async () => {
    expect(await loadAdminInitialData("audit")).toEqual({ allowed: true, key: "audit?page=1", data: { rows: [], total: 0 } });
    expect(mocks.range).toHaveBeenCalledWith(0, 24);
  });
  it.each([null, { role: null }, { role: "payments" }])("denies owner audit data before any read: %j", async (session) => {
    mocks.session.mockResolvedValue(session);
    expect(await loadAdminInitialData("audit")).toEqual({ allowed: false });
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.payments).not.toHaveBeenCalled();
  });
  it("preserves database errors so the page offers retry", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "offline" } });
    await expect(loadAdminInitialData("overview")).rejects.toThrow("database unavailable");
  });
});
