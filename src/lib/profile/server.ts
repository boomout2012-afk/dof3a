import "server-only";
import { cache } from "react";
import { requireAuth } from "@/lib/auth/require-auth";
import { getAdminRole } from "@/lib/admin/server";
import { createPaymentServiceClient } from "@/lib/payments/server";
import type { AccountIdentityResult } from "./types";

// React only shares this result within a server render. Every new request
// verifies the current user and membership; there is no persistent identity cache.
export const loadAccountIdentity = cache(async (): Promise<AccountIdentityResult> => {
  try {
    const auth = await requireAuth();
    if (auth.error) return { status: "unauthorized" };
    const [role, profile] = await Promise.all([
      getAdminRole(createPaymentServiceClient(), auth.user.id),
      auth.supabase.from("profiles")
        .select("id, full_name, academic_path, selected_subjects, language_preference")
        .eq("id", auth.user.id)
        .maybeSingle(),
    ]);
    if (!role && (profile.error || !profile.data)) return { status: "unavailable" };
    return {
      status: "ready",
      identity: {
        id: auth.user.id,
        name: typeof auth.user.user_metadata?.full_name === "string" ? auth.user.user_metadata.full_name : "",
        role,
        profile: profile.data,
      },
    };
  } catch {
    return { status: "unavailable" };
  }
});
