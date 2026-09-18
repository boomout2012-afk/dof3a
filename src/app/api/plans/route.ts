import { NextResponse } from "next/server";
import { loadSubscriptionOffer } from "@/lib/payments/offer";

export async function GET() {
  try {
    return NextResponse.json(await loadSubscriptionOffer(), { headers: { "Cache-Control": "public, max-age=30" } });
  } catch {
    return NextResponse.json({ message: "تعذّر تحميل الأسعار الآن." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
