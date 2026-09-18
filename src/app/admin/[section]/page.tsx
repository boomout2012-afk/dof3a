import { notFound } from "next/navigation";
import { adminPageSession as adminSession } from "@/lib/admin/page-session";
import { adminArea, canAccess } from "@/lib/admin/permissions";
import { Students } from "@/components/admin/Students";
import { AdminAccount } from "@/components/admin/Account";
import { AdminAudit } from "@/components/admin/Audit";
import { AdminPaymentsWorkspace } from "@/components/payments/AdminPaymentsWorkspace";
import { AdminPageData } from "@/components/admin/PageData";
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
      return <AdminPageData section="students"><Students /></AdminPageData>;
    case "account":
      return <AdminAccount />;
    case "audit":
      return <AdminPageData section="audit"><AdminAudit /></AdminPageData>;
    case "plans":
      return <AdminPageData section="plans" payment><AdminPaymentsWorkspace sectionOverride="plans" /></AdminPageData>;
    case "banks":
      return <AdminPageData section="banks" payment><AdminPaymentsWorkspace sectionOverride="banks" /></AdminPageData>;
    default:
      notFound();
  }
}
