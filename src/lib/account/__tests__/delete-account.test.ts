import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const boundary = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  createClient: vi.fn(),
  getAdminRole: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({ createClient: boundary.createClient }));
vi.mock("@/lib/auth/require-auth", () => ({ requireAuth: boundary.requireAuth }));
vi.mock("@/lib/admin/roles", () => ({ getAdminRole: boundary.getAdminRole }));

import { DELETE } from "@/app/api/account/route";

const ORIGIN = "https://dof3a.example";
const STUDENT_ID = "11111111-1111-4111-8111-111111111111";

type Result = { data: unknown; error: unknown };

function fakeDb(options: { pending?: Result; receipts?: Result; removeError?: unknown; deleteError?: unknown } = {}) {
  const calls = { removed: [] as string[][], deletedUser: null as string | null, filters: [] as unknown[][] };
  const pending = options.pending ?? { data: [], error: null };
  const receipts = options.receipts ?? { data: [], error: null };
  const db = {
    from(table: string) {
      const builder = {
        select: () => builder,
        eq: (...args: unknown[]) => { calls.filters.push([table, "eq", ...args]); return builder; },
        in: (...args: unknown[]) => { calls.filters.push([table, "in", ...args]); return builder; },
        limit: () => Promise.resolve(pending),
        then: (resolve: (value: Result) => unknown, reject?: (reason: unknown) => unknown) =>
          Promise.resolve(table === "payment_receipts" ? receipts : pending).then(resolve, reject),
      };
      return builder;
    },
    storage: {
      from: (bucket: string) => ({
        remove: async (paths: string[]) => {
          expect(bucket).toBe("payment-receipts");
          calls.removed.push(paths);
          return { data: [], error: options.removeError ?? null };
        },
      }),
    },
    auth: {
      admin: {
        deleteUser: async (id: string) => {
          calls.deletedUser = id;
          return { data: {}, error: options.deleteError ?? null };
        },
      },
    },
  };
  return { db, calls };
}

function request(body: unknown, origin: string | null = ORIGIN) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (origin) headers.origin = origin;
  return new NextRequest(`${ORIGIN}/api/account`, { method: "DELETE", headers, body: JSON.stringify(body) });
}

const signOut = vi.fn();

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.example");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-test-key");
  signOut.mockResolvedValue({ error: null });
  boundary.requireAuth.mockResolvedValue({
    user: { id: STUDENT_ID },
    supabase: { auth: { signOut } },
    error: null,
  });
  boundary.getAdminRole.mockResolvedValue(null);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("DELETE /api/account", () => {
  it("refuses a cross-origin request before touching the account", async () => {
    const { db, calls } = fakeDb();
    boundary.createClient.mockReturnValue(db);
    const res = await DELETE(request({ confirm: "حذف" }, "https://evil.example"));
    expect(res.status).toBe(403);
    expect(boundary.requireAuth).not.toHaveBeenCalled();
    expect(calls.deletedUser).toBeNull();
  });

  it("requires a signed-in user", async () => {
    const { NextResponse } = await import("next/server");
    boundary.requireAuth.mockResolvedValue({
      user: null, supabase: null, error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    });
    const res = await DELETE(request({ confirm: "حذف" }));
    expect(res.status).toBe(401);
    expect(boundary.createClient).not.toHaveBeenCalled();
  });

  it("requires the typed confirmation word", async () => {
    const { db, calls } = fakeDb();
    boundary.createClient.mockReturnValue(db);
    for (const body of [{}, { confirm: "delete" }, { confirm: "" }, null]) {
      const res = await DELETE(request(body));
      expect(res.status).toBe(400);
    }
    expect(calls.deletedUser).toBeNull();
  });

  it("does not delete admin accounts", async () => {
    const { db, calls } = fakeDb();
    boundary.createClient.mockReturnValue(db);
    boundary.getAdminRole.mockResolvedValue("payments");
    const res = await DELETE(request({ confirm: "حذف" }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("admin_account");
    expect(calls.deletedUser).toBeNull();
    expect(calls.removed).toHaveLength(0);
  });

  it("does not delete while a payment is under review", async () => {
    const { db, calls } = fakeDb({ pending: { data: [{ id: "order-1" }], error: null } });
    boundary.createClient.mockReturnValue(db);
    const res = await DELETE(request({ confirm: " حذف " }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("payment_pending");
    expect(calls.deletedUser).toBeNull();
  });

  it("removes receipt images, then deletes only the signed-in user", async () => {
    const paths = Array.from({ length: 101 }, (_, i) => `${STUDENT_ID}/order/${i}.jpg`);
    const { db, calls } = fakeDb({ receipts: { data: paths.map(storage_path => ({ storage_path })), error: null } });
    boundary.createClient.mockReturnValue(db);
    const res = await DELETE(request({ confirm: "حذف" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: true });
    expect(calls.removed.map(batch => batch.length)).toEqual([100, 1]);
    expect(calls.removed.flat()).toEqual(paths);
    expect(calls.deletedUser).toBe(STUDENT_ID);
    expect(calls.filters).toContainEqual(["payment_receipts", "eq", "user_id", STUDENT_ID]);
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("keeps the account when receipt images cannot be removed", async () => {
    const { db, calls } = fakeDb({
      receipts: { data: [{ storage_path: `${STUDENT_ID}/o/r.jpg` }], error: null },
      removeError: { message: "storage down" },
    });
    boundary.createClient.mockReturnValue(db);
    const res = await DELETE(request({ confirm: "حذف" }));
    expect(res.status).toBe(503);
    expect(calls.deletedUser).toBeNull();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("reports a failed auth deletion without leaking provider text", async () => {
    const { db } = fakeDb({ deleteError: { message: "Database error deleting user: violates foreign key" } });
    boundary.createClient.mockReturnValue(db);
    const res = await DELETE(request({ confirm: "حذف" }));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toBe("deletion_unavailable");
    expect(JSON.stringify(body)).not.toContain("foreign key");
  });
});
