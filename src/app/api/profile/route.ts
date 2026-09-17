import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/require-auth";
import { getAdminRole } from "@/lib/admin/server";
import { createPaymentServiceClient } from "@/lib/payments/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  try {
    const [role, profile] = await Promise.all([
      getAdminRole(createPaymentServiceClient(), auth.user.id),
      auth.supabase
        .from("profiles")
        .select(
          "id, full_name, academic_path, selected_subjects, language_preference",
        )
        .eq("id", auth.user.id)
        .maybeSingle(),
    ]);
    if (!role && (profile.error || !profile.data))
      throw new Error("Profile unavailable");
    return NextResponse.json(
      {
        id: auth.user.id,
        name: auth.user.user_metadata?.full_name || "",
        role,
        profile: profile.data,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return NextResponse.json(
      { error: "Failed to load account" },
      { status: 503 },
    );
  }
}
