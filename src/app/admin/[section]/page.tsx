import { notFound } from "next/navigation";
import { adminPageSession as adminSession } from "@/lib/admin/page-session";
import { adminArea, canAccess } from "@/lib/admin/permissions";
import { Students } from "@/components/admin/Students";
import { AdminAccount } from "@/components/admin/Account";
import { AdminAudit } from "@/components/admin/Audit";
import { AdminPaymentsWorkspace } from "@/components/payments/AdminPaymentsWorkspace";
export default async function Page(props: {
  params: Promise<{ section: string }>;
}) {
  const params = await props.params;
  const session = await adminSession();
  if (!canAccess(session?.role || null, adminArea("/admin/" + params.section)))
    return (
      <p className="p-8" role="alert">
        هذا القسم غير متاح لدورك الحالي.
      </p>
    );
  switch (params.section) {
    case "students":
      return <Students />;
    case "account":
      return <AdminAccount />;
    case "audit":
      return <AdminAudit />;
    case "plans":
      return <AdminPaymentsWorkspace sectionOverride="plans" />;
    case "banks":
      return <AdminPaymentsWorkspace sectionOverride="banks" />;
    default:
      notFound();
  }
}
