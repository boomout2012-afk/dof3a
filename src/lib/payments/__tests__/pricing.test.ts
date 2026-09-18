import { describe, expect, it } from "vitest";
import { resolvePlanPrice } from "../pricing";
import type { PaymentPlan } from "../types";
const plan: PaymentPlan = { id: "premium_monthly", price_minor: 7999900, offer_price_minor: 4999900,
  offer_starts_at: "2026-09-18T12:00:00Z", offer_ends_at: "2026-09-25T12:00:00Z",
  currency: "SDG", duration_days: 30, limits: { chat: 100, quiz: 20, guide: 20 }, enabled: true };
describe("dated subscription pricing", () => {
  it("uses the exact offer price and savings while active", () => {
    expect(resolvePlanPrice(plan, Date.parse(plan.offer_starts_at!))).toEqual({ price: 4999900, regular: 7999900, active: true, saving: 3000000 });
  });
  it.each(["2026-09-18T11:59:59Z", "2026-09-25T12:00:00Z", "2026-09-26T12:00:00Z"])("uses the standard price outside the offer: %s", now => {
    expect(resolvePlanPrice(plan, Date.parse(now))).toMatchObject({ price: 7999900, active: false, saving: 0 });
  });
  it("resolves expiry from a previously discounted API response", () => {
    expect(resolvePlanPrice({ ...plan, price_minor: 4999900, regular_price_minor: 7999900 }, Date.parse(plan.offer_ends_at!)).price).toBe(7999900);
  });
  it("does not advertise invalid or missing discounts", () => {
    expect(resolvePlanPrice({ ...plan, offer_price_minor: 9999900 }).active).toBe(false);
    expect(resolvePlanPrice({ ...plan, offer_ends_at: null }).active).toBe(false);
  });
});
