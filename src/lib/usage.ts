import type { SupabaseClient } from "@supabase/supabase-js";

export type UsageFeature = "chat" | "quiz" | "guide";

export interface UsageSummary {
  feature: UsageFeature;
  used: number;
  dailyLimit: number;
  remaining: number;
  unlimited?: boolean;
}

interface UsageResult {
  allowed: boolean;
  remaining: number;
  dailyLimit: number;
  unavailable: boolean;
}

const unavailable: UsageResult = { allowed: false, remaining: 0, dailyLimit: 0, unavailable: true };
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/** Reserve quota before AI work. A quiz reservation also authorizes its first grading. */
export async function checkUsage(
  supabase: SupabaseClient,
  userId: string,
  feature: UsageFeature,
  quizId?: string
): Promise<UsageResult> {
  try {
    const { data, error } = await supabase.rpc(
      quizId ? "reserve_quiz_generation" : "check_and_increment_usage",
      quizId ? { p_user_id: userId, p_quiz_id: quizId } : { p_user_id: userId, p_feature: feature }
    );
    const row = data?.[0];
    if (error || !row || typeof row.allowed !== "boolean" || !isCount(row.remaining) || !isCount(row.daily_limit)) {
      console.error("[usage] allowance unavailable", { feature, code: error?.code });
      return unavailable;
    }
    return { allowed: row.allowed, remaining: row.remaining, dailyLimit: row.daily_limit, unavailable: false };
  } catch {
    return unavailable;
  }
}

export function usageUnavailableResponse(): Response {
  return Response.json(
    { error: "usage_unavailable", message: "تعذر التحقق من الرصيد الآن. حاول مرة أخرى بعد قليل.", retryable: true },
    { status: 503, headers: { "Retry-After": "15" } }
  );
}

/** The database supplies one consistent Khartoum-day and active-plan snapshot. */
export async function getUsageSummary(supabase: SupabaseClient, userId: string): Promise<UsageSummary[]> {
  const { data, error } = await supabase.rpc("get_usage_summary", { p_user_id: userId });
  const features: UsageFeature[] = ["chat", "quiz", "guide"];
  if (error || !Array.isArray(data) || data.length !== features.length) {
    throw new Error("Usage is temporarily unavailable");
  }
  return features.map((feature) => {
    const row = data.find((item) => item.feature === feature);
    if (!row || !isCount(row.used) || !isCount(row.daily_limit) || !isCount(row.remaining)) {
      throw new Error("Usage is temporarily unavailable");
    }
    // The database bypasses counting for verified admin memberships. This marker
    // preserves compatibility with the existing integer-only RPC contract.
    const unlimited = row.daily_limit === 2147483647 && row.remaining === 2147483647;
    return { feature, used: row.used, dailyLimit: row.daily_limit, remaining: row.remaining, ...(unlimited ? { unlimited: true } : {}) };
  });
}
