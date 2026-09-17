import { Suspense } from "react";
import { AdminPaymentsWorkspace } from "@/components/payments/AdminPaymentsWorkspace";
import { PaymentLoading } from "@/components/payments/ui";
import { adminPageSession as adminSession } from "@/lib/admin/page-session";
import { canAccess } from "@/lib/admin/permissions";

export default async function AdminPaymentsPage() {
  const session = await adminSession();
  if (!canAccess(session?.role || null, "payments"))
    return <p className="p-8">هذا القسم متاح لمسؤولي المدفوعات فقط.</p>;
  return (
    <Suspense fallback={<PaymentLoading />}>
      <AdminPaymentsWorkspace />
    </Suspense>
  );
}
