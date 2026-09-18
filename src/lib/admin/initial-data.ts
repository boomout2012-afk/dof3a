import "server-only";
import { adminPageSession } from "./page-session";
import { canAccess, type AdminArea } from "./permissions";
import { checked } from "./server";
import { getAdminPaymentSummary } from "@/lib/payments/operations";
import { adminPaymentQuerySchema } from "@/lib/payments/admin-query";
import type { AdminPaymentSection } from "@/lib/payments/admin-navigation";

// Reuse the layout's verified session. No second browser/API auth waterfall.
export async function loadAdminInitialData(section: "overview" | "students" | "audit" | AdminPaymentSection, payment = false) {
  const session = await adminPageSession();
  const area: AdminArea = payment ? "payments" : section as AdminArea;
  if (!session || !canAccess(session.role, area)) return { allowed: false as const };
  const { db, user } = session;
  if (payment) return {
    allowed: true as const, key: `payments:${section}`,
    data: await getAdminPaymentSummary(db, adminPaymentQuerySchema.parse({ view: section })),
  };
  if (section === "overview") return {
    allowed: true as const, key: "overview",
    data: checked(await db.rpc("admin_overview", { p_actor: user.id })),
  };
  if (section === "students") return {
    allowed: true as const, key: "students?page=1&search=",
    data: checked(await db.rpc("admin_students", { p_actor: user.id, p_search: "", p_page: 1 })),
  };
  const result = await db.from("admin_audit_events").select("*", { count: "exact" })
    .order("created_at", { ascending: false }).order("id").range(0, 24);
  return { allowed: true as const, key: "audit?page=1", data: { rows: checked(result), total: result.count } };
}
