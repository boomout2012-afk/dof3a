import { adminArea, canAccess, type AdminRole } from "@/lib/admin/permissions";
import { getAdminPaymentUrl } from "@/lib/payments/admin-navigation";

/** Login returns a fixed internal page, never an arbitrary return URL. */
export function loginDestination(role: AdminRole | null, next?: string | null, section?: string | null): string {
  if (!role && next === "/billing") return "/billing";
  if (next && /^\/admin(?:\/(?:payments|students|audit|account|plans|banks))?$/.test(next) && canAccess(role, adminArea(next))) {
    return next === "/admin/payments" ? getAdminPaymentUrl(section) : next;
  }
  return role ? "/admin" : "/dashboard";
}

/** Check the server response before passing it to the client router. */
export function isLoginDestination(value: unknown): value is string {
  return typeof value === "string" && (
    value === "/dashboard" || value === "/billing" || /^\/admin(?:\/(?:students|audit|account|plans|banks))?$/.test(value) ||
    /^\/admin\/payments\?section=(orders|statements|settings|audit)$/.test(value)
  );
}
