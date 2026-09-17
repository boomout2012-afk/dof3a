export type AdminPaymentSection = "orders" | "statements" | "settings" | "audit" | "plans" | "banks";

export function getAdminPaymentSection(value?: string | null): AdminPaymentSection {
  return value === "statements" || value === "settings" || value === "audit" ? value : "orders";
}

export function getAdminPaymentUrl(section?: string | null): string {
  return `/admin/payments?section=${getAdminPaymentSection(section)}`;
}

// This is an allowlist for one internal destination, not a general return URL.
export function getPaymentLoginDestination(next?: string | null, section?: string | null): string {
  return next === "/admin/payments" ? getAdminPaymentUrl(section) : "/dashboard";
}
