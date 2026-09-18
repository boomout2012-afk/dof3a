import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AdminRole } from "@/lib/admin/permissions";

export async function getAdminRole(db: SupabaseClient, userId: string): Promise<AdminRole | null> {
  const { data, error } = await db.from("admin_memberships").select("role").eq("user_id", userId).maybeSingle();
  if (!error) return data?.role === "owner" || data?.role === "payments" ? data.role : null;
  if (!["PGRST205", "42P01"].includes(error.code)) throw new Error("admin_role_unavailable");

  // Compatibility applies only before the membership migration exists. A
  // removed membership must not regain access through an old payment-admin row.
  const legacy = await db.from("payment_admins").select("user_id").eq("user_id", userId).maybeSingle();
  if (legacy.error) throw new Error("admin_role_unavailable");
  return legacy.data ? "payments" : null;
}
