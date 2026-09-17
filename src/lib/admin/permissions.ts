export type AdminRole = "owner" | "payments";
export type AdminArea =
  "overview" | "payments" | "students" | "audit" | "account";
export const roleNames: Record<AdminRole, string> = {
  owner: "مدير الموقع",
  payments: "الدفع والطلاب والاشتراكات",
};
export function canAccess(role: AdminRole | null, area: AdminArea): boolean {
  if (!role) return false;
  if (role === "owner") return true;
  if (["overview", "account"].includes(area)) return true;
  return role === "payments" && ["payments", "students"].includes(area);
}
export function adminArea(path: string): AdminArea {
  if (
    path.startsWith("/admin/payments") ||
    path === "/admin/plans" ||
    path === "/admin/banks"
  )
    return "payments";
  if (path.startsWith("/admin/students")) return "students";
  if (path.startsWith("/admin/audit")) return "audit";
  if (path.startsWith("/admin/account")) return "account";
  return "overview";
}
