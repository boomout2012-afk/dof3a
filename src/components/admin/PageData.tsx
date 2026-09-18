import type { ReactNode } from "react";
import { AdminInitialData } from "./InitialData";
import { loadAdminInitialData } from "@/lib/admin/initial-data";

export async function AdminPageData({ section, payment = false, children }: {
  section: Parameters<typeof loadAdminInitialData>[0]; payment?: boolean; children: ReactNode;
}) {
  const initial = await loadAdminInitialData(section, payment);
  if (!initial.allowed) return <p className="p-8" role="alert">هذا القسم غير متاح لدورك الحالي.</p>;
  return <AdminInitialData dataKey={initial.key} data={initial.data}>{children}</AdminInitialData>;
}
