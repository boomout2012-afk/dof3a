import type { SupabaseClient } from "@supabase/supabase-js";

export type UsageFeature = "chat" | "quiz" | "guide";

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
