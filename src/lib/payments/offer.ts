import "server-only";
import { unstable_cache } from "next/cache";
import { createPaymentServiceClient, checkQuery } from "./server";
import type { PaymentLimits, PaymentPlan } from "./types";

export interface SubscriptionOffer {
  plan: PaymentPlan | null;
  freeLimits: PaymentLimits;
  checkoutAvailable: boolean;
}

// Only public catalogue data is cached. Never cache account or grant records here.
export const loadSubscriptionOffer = unstable_cache(async (): Promise<SubscriptionOffer> => {
  const db = createPaymentServiceClient();
  const [plan, limits, accounts] = await Promise.all([
    db.from("payment_plans").select("id,price_minor,currency,duration_days,limits,enabled,offer_price_minor,offer_starts_at,offer_ends_at").eq("id", "premium_monthly").maybeSingle(),
    db.from("usage_limits").select("feature,daily_limit"),
    db.from("payment_bank_accounts").select("id").eq("enabled", true).limit(1),
  ]);
  [plan, limits, accounts].forEach(result => checkQuery(result.error));
  const freeLimits = { chat: 0, quiz: 0, guide: 0 };
  for (const feature of ["chat", "quiz", "guide"] as const) {
    const limit = limits.data?.find(row => row.feature === feature)?.daily_limit;
    if (!Number.isSafeInteger(limit) || limit < 0) throw new Error("Catalogue unavailable");
    freeLimits[feature] = limit;
  }
  return { plan: plan.data, freeLimits,
    checkoutAvailable: Boolean(plan.data?.enabled && plan.data.price_minor > 0 && accounts.data?.length) };
}, ["subscription-catalogue-v1"], { revalidate: 60 });
