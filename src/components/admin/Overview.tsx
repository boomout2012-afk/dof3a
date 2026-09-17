"use client";
import Link from "next/link";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { AdminPage, LoadState, useAdminData } from "./shared";
import { money } from "@/components/payments/client";
export function AdminOverview() {
  const { data, error, loading, refresh } =
    useAdminData<Record<string, number>>("overview");
  return (
    <AdminPage
      title="كل ما يحتاج انتباهك، هنا."
      description="تابع الطلاب والاشتراكات وطلبات الدفع من مكان واحد."
    >
      <LoadState {...{ loading, error }} retry={refresh} />
      {data && (
        <>
          <section className="admin-overview-banner">
            <div>
              <span className="eyebrow">قائمة العمل</span>
              <h2>
                {data.review + data.flagged > 0
                  ? `${data.review + data.flagged} طلب يحتاج مراجعتك`
                  : "لا توجد مراجعات معلّقة"}
              </h2>
              <p>ابدأ بالإيصالات والاختلافات التي تحتاج قراراً.</p>
              <Link
                className="primary-button"
                href="/admin/payments?section=orders"
              >
                افتح مساحة العمل <ArrowLeft size={17} />
              </Link>
            </div>
            <CheckCircle2 size={72} strokeWidth={1} aria-hidden="true" />
          </section>
          <section className="admin-stats" aria-label="إحصاءات الموقع">
            {[
              ["الطلاب", data.students],
              ["اشتراكات نشطة", data.activeSubscriptions],
              ["إيصالات للمراجعة", data.review],
              ["بانتظار المطابقة", data.awaiting],
            ].map(([label, value]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{value?.toLocaleString("ar")}</strong>
              </div>
            ))}
          </section>
          <section className="admin-columns">
            <div className="admin-panel">
              <h2>ملخص المدفوعات</h2>
              <dl className="admin-details">
                <div>
                  <dt>مدفوعات مقبولة ومطابقة</dt>
                  <dd>{money(data.matchedTotal)}</dd>
                </div>
                <div>
                  <dt>مقبولة بانتظار التحقق البنكي</dt>
                  <dd>{money(data.pendingTotal)}</dd>
                </div>
              </dl>
              <p className="text-xs text-text-secondary leading-7">
                إجماليات كل الفترات. المدفوعات غير المطابقة لا تُعرض كأموال
                مؤكدة.
              </p>
            </div>
            <div className="admin-panel">
              <h2>الخطوة التالية</h2>
              <Link
                className="admin-action-row"
                href="/admin/payments?section=orders"
              >
                راجع الإيصالات <span>{data.review}</span>
              </Link>
              <Link
                className="admin-action-row"
                href="/admin/payments?section=statements"
              >
                طابق كشوف الحساب <ArrowLeft size={16} />
              </Link>
            </div>
          </section>
        </>
      )}
    </AdminPage>
  );
}
