import type { SupabaseClient } from "@supabase/supabase-js";

export type UsageFeature = "chat" | "quiz" | "guide";

export interface UsageSummary {
  feature: UsageFeature;
  used: number;
  dailyLimit: number;
  remaining: number;
}

interface UsageResult {
  allowed: boolean;
  remaining: number;
  dailyLimit: number;
}

/**
 * Checks and atomically increments daily usage for a user/feature pair.
 * Fails open: if the RPC errors, the request is allowed through
 * (don't block students over a monitoring failure).
 */
export async function checkUsage(
  supabase: SupabaseClient,
  userId: string,
  feature: UsageFeature
): Promise<UsageResult> {
  const { data, error } = await supabase.rpc("check_and_increment_usage", {
    p_user_id: userId,
    p_feature: feature,
  });

  if (error) {
    console.error(
      `[usage] check failed for ${userId}/${feature}:`,
      error.message
    );
    return { allowed: true, remaining: -1, dailyLimit: -1 };
  }

  const row = data?.[0];

  if (!row) {
    console.error(`[usage] empty result for ${userId}/${feature}`);
    return { allowed: true, remaining: -1, dailyLimit: -1 };
  }

  return {
    allowed: row.allowed,
    remaining: row.remaining,
    dailyLimit: row.daily_limit,
  };
}

/**
 * Reads current usage counts for all features WITHOUT incrementing.
 * Used by the dashboard and feature pages to display remaining credits.
 * Fails gracefully: returns default limits with zero usage on error.
 */
export async function getUsageSummary(
  supabase: SupabaseClient,
  userId: string
): Promise<UsageSummary[]> {
  const DEFAULT_LIMITS: Record<string, number> = { chat: 5, quiz: 2, guide: 2 };
  const features: UsageFeature[] = ["chat", "quiz", "guide"];

  // 1. Fetch all limits from usage_limits table
  const { data: limits, error: limitsError } = await supabase
    .from("usage_limits")
    .select("feature, daily_limit");

  if (limitsError) {
    console.error("[usage-api] failed to fetch limits:", limitsError.message);
  }

  // 2. Fetch today's usage for this user from daily_usage table.
  // daily_usage.usage_date is set by the RPC using Africa/Khartoum timezone.
  // We fetch the most recent rows per feature; if no row exists for today, used=0.
  const { data: usage, error: usageError } = await supabase
    .from("daily_usage")
    .select("feature, usage_date, count")
    .eq("user_id", userId)
    .order("usage_date", { ascending: false });

  if (usageError) {
    console.error("[usage-api] failed to fetch daily usage:", usageError.message);
  }

  // 3. Build summary for each feature
  return features.map((f) => {
    const limitRow = limits?.find((l: { feature: string; daily_limit: number }) => l.feature === f);
    const dailyLimit = limitRow?.daily_limit ?? DEFAULT_LIMITS[f] ?? 20;
    // Find the most recent usage row for this feature
    const usageRow = usage?.find((u: { feature: string; usage_date: string; count: number }) => u.feature === f);
    const used = usageRow?.count ?? 0;
    return { feature: f, used, dailyLimit, remaining: Math.max(0, dailyLimit - used) };
  });
}
