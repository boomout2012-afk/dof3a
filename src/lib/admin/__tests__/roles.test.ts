import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { getAdminRole } from "../roles";
import { isPaymentAdmin } from "@/lib/payments/server";

function fixture(membership: { data: unknown; error: unknown }, legacy = { data: { user_id: "staff" }, error: null as unknown }) {
  const from = vi.fn((table: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => table === "admin_memberships" ? membership : legacy }) }) }));
  return { db: { from } as never, from };
}

describe("shared administrator authority", () => {
  it.each([null, { role: "content" }, { role: "student" }])("never restores access from stale legacy rows for membership %j", async data => {
    const { db, from } = fixture({ data, error: null });
    expect(await getAdminRole(db, "staff")).toBeNull();
    expect(await isPaymentAdmin(db, "staff")).toBe(false);
    expect(from.mock.calls.every(([table]) => table === "admin_memberships")).toBe(true);
  });
  it.each(["owner", "payments"])("uses current %s membership without consulting legacy roles", async role => {
    const { db, from } = fixture({ data: { role }, error: null });
    expect(await getAdminRole(db, "staff")).toBe(role);
    expect(await isPaymentAdmin(db, "staff")).toBe(true);
    expect(from.mock.calls.every(([table]) => table === "admin_memberships")).toBe(true);
  });
  it.each(["42P01", "PGRST205"])("supports an unmigrated database only for %s", async code => {
    const { db } = fixture({ data: null, error: { code } });
    expect(await getAdminRole(db, "staff")).toBe("payments");
  });
  it.each(["42501", "PGRST000", "57014"])("fails closed on lookup error %s", async code => {
    const { db, from } = fixture({ data: null, error: { code } });
    await expect(isPaymentAdmin(db, "staff")).rejects.toThrow("admin_role_unavailable");
    expect(from).toHaveBeenCalledTimes(1);
  });
  it("fails closed when the legacy lookup also fails", async () => {
    const { db } = fixture({ data: null, error: { code: "42P01" } }, { data: { user_id: "staff" }, error: { code: "57014" } });
    await expect(getAdminRole(db, "staff")).rejects.toThrow("admin_role_unavailable");
  });
});
