import { Suspense } from "react";
import { AdminPaymentsWorkspace } from "@/components/payments/AdminPaymentsWorkspace";
import { PaymentLoading } from "@/components/payments/ui";

export default function AdminPaymentsPage() {
  return <Suspense fallback={<PaymentLoading />}><AdminPaymentsWorkspace /></Suspense>;
}
