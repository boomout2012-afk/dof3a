import { NextResponse } from "next/server";
import { loadAccountIdentity } from "@/lib/profile/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await loadAccountIdentity();
  const headers = { "Cache-Control": "private, no-store" };
  if (result.status === "unauthorized") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  }
  if (result.status === "unavailable") {
    return NextResponse.json({ error: "Failed to load account" }, { status: 503, headers });
  }
  return NextResponse.json(result.identity, { headers });
}