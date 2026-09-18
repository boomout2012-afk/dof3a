import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/require-auth";
import { createPaymentServiceClient } from "@/lib/payments/server";
import { loadSubscriptionOffer } from "@/lib/payments/offer";

export async function GET() {
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  try {
    const [offer, grants] = await Promise.all([
      loadSubscriptionOffer(),
      createPaymentServiceClient().from("subscription_grants").select("starts_at,expires_at")
        .eq("user_id", auth.user.id).is("revoked_at", null).gt("expires_at", new Date().toISOString()),
    ]);
    if (grants.error) throw new Error("Subscription unavailable");
    const active = grants.data?.some(grant => Date.parse(grant.starts_at) <= Date.now());
    const expiresAt = active ? grants.data!.reduce((latest, grant) => grant.expires_at > latest ? grant.expires_at : latest, "") : null;
    return NextResponse.json({ ...offer, subscription: { tier: active ? "premium" : "free", expiresAt } },
      { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ message: "تعذّر تحميل الاشتراك الآن." }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
}
