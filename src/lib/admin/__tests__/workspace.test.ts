import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
const mocks = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin/server", () => ({
  checked: (result: { data: unknown }) => result.data,
  adminRoute: async (_req: unknown, _area: unknown, handler: (value: unknown) => Promise<unknown>) => {
    const query = { select: () => query, eq: () => query, order: () => query, limit: async () => ({ data: [], error: null }) };
    return NextResponse.json(await handler({ db: { auth: { admin: { getUserById: mocks.getUser } }, from: () => query }, user: { id: "admin" } }));
  },
}));
import { GET } from "@/app/api/admin/workspace/[section]/route";
const userId = "11111111-1111-4111-8111-111111111111";
beforeEach(() => vi.clearAllMocks());
describe("student detail display metadata", () => {
  it.each([{ nested: "value" }, ["unexpected"], 42, true, null])("normalizes untrusted full_name %j into renderable text", async full_name => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: userId, user_metadata: { full_name } } }, error: null });
    const response = await GET(new NextRequest(`https://dof3a.example/api/admin/workspace/students?id=${userId}`), { params: Promise.resolve({ section: "students" }) });
    expect(response.status).toBe(200);
    expect((await response.json()).name).toBe("");
  });
  it("preserves a normal display name", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: userId, user_metadata: { full_name: "Synthetic Student" } } }, error: null });
    const response = await GET(new NextRequest(`https://dof3a.example/api/admin/workspace/students?id=${userId}`), { params: Promise.resolve({ section: "students" }) });
    expect((await response.json()).name).toBe("Synthetic Student");
  });
});
