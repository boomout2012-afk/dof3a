import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/require-auth";
import { getUsageSummary } from "@/lib/usage";

export async function GET() {
  // --- Auth enforcement (T-03-01: only return usage for authenticated user) ---
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const { user, supabase } = auth;

  try {
    const usage = await getUsageSummary(supabase, user.id);
    return NextResponse.json({ usage });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[usage-api] GET failed:", message);
    return NextResponse.json(
      { error: "Failed to fetch usage" },
      { status: 500 }
    );
  }
}
