import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkUsage, getUsageSummary } from "../usage";

function client(result: unknown) {
  return { rpc: vi.fn().mockResolvedValue(result) } as unknown as SupabaseClient;
}

describe("usage allowance", () => {
  it.each([
    { data: null, error: { message: "database unavailable" } },
    { data: [], error: null },
    { data: [{ allowed: true, remaining: -1, daily_limit: -1 }], error: null },
  ])("denies work when allowance cannot be verified", async (result) => {
    expect(await checkUsage(client(result), "student", "chat"))
      .toMatchObject({ allowed: false, unavailable: true });
  });

  it("distinguishes exhausted quota from an unavailable database", async () => {
    expect(await checkUsage(client({ data: [{ allowed: false, remaining: 0, daily_limit: 5 }], error: null }), "student", "chat"))
      .toEqual({ allowed: false, remaining: 0, dailyLimit: 5, unavailable: false });
  });

  it("uses the database's current-day and effective-plan snapshot", async () => {
    const db = client({ data: [
      { feature: "chat", used: 0, daily_limit: 50, remaining: 50 },
      { feature: "quiz", used: 2, daily_limit: 10, remaining: 8 },
      { feature: "guide", used: 0, daily_limit: 10, remaining: 10 },
    ], error: null });
    expect(await getUsageSummary(db, "student")).toEqual([
      { feature: "chat", used: 0, dailyLimit: 50, remaining: 50 },
      { feature: "quiz", used: 2, dailyLimit: 10, remaining: 8 },
      { feature: "guide", used: 0, dailyLimit: 10, remaining: 10 },
    ]);
    expect(db.rpc).toHaveBeenCalledWith("get_usage_summary", { p_user_id: "student" });
  });

  it("does not display invented free allowance on a failed summary read", async () => {
    await expect(getUsageSummary(client({ data: null, error: { message: "offline" } }), "student"))
      .rejects.toThrow("Usage is temporarily unavailable");
  });
});
