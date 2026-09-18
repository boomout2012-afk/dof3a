import type { PaymentPlan } from "./types";

export function resolvePlanPrice(plan: PaymentPlan, now = Date.now()) {
  const regular = plan.regular_price_minor ?? plan.price_minor;
  const active = regular != null && plan.offer_price_minor != null
    && plan.offer_price_minor > 0 && plan.offer_price_minor < regular
    && now >= Date.parse(plan.offer_starts_at || "")
    && now < Date.parse(plan.offer_ends_at || "");
  return { price: active ? plan.offer_price_minor! : regular, regular, active,
    saving: active ? regular! - plan.offer_price_minor! : 0 };
}
