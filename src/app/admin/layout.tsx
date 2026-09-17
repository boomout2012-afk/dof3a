import type { Metadata } from "next";
import { AdminShell } from "@/components/payments/AdminShell";

export const metadata: Metadata = {
  title: "إدارة المدفوعات | دفعة",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
