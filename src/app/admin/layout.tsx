import type { Metadata } from "next";
import { AdminFrame } from "@/components/admin/AdminFrame";
import { adminPageSession as adminSession } from "@/lib/admin/page-session";
import { redirect } from "next/navigation";
import { Suspense } from "react";

export const metadata: Metadata = {
  title: "إدارة دفعة",
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await adminSession();
  if (!session) redirect("/auth/login?next=/admin");
  if (!session.role) redirect("/dashboard");
  return (
    <Suspense>
      <AdminFrame
        role={session.role}
        email={session.user.email || ""}
        name={typeof session.user.user_metadata?.full_name === "string" ? session.user.user_metadata.full_name : ""}
      >
        {children}
      </AdminFrame>
    </Suspense>
  );
}
