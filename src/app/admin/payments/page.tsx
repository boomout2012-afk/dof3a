import { Suspense } from "react";
import { AdminPaymentsWorkspace } from "@/components/payments/AdminPaymentsWorkspace";
import { PaymentLoading } from "@/components/payments/ui";
import { AdminPageData } from "@/components/admin/PageData";
import { getAdminPaymentSection } from "@/lib/payments/admin-navigation";

export default async function AdminPaymentsPage({ searchParams }: {
  searchParams: Promise<{ section?: string | string[] }>;
}) {
  const params = await searchParams;
  const section = getAdminPaymentSection(typeof params.section === "string" ? params.section : null);
  return (
    <Suspense fallback={<PaymentLoading />}>
      <AdminPageData section={section} payment>
        <AdminPaymentsWorkspace />
      </AdminPageData>
    </Suspense>
  );
}
