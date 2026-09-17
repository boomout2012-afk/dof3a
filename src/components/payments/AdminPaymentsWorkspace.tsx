"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAdminInitialData } from "@/components/admin/InitialData";
import {
  getAdminPaymentSection,
  type AdminPaymentSection,
  getAdminPaymentUrl,
} from "@/lib/payments/admin-navigation";
import PageHeading from "@/components/PageHeading";
import type {
  AdminPaymentQuery,
  AdminPaymentSummary,
} from "@/lib/payments/types";
import { dateTime, usePaymentData } from "@/components/payments/client";
import { AdminPager } from "@/components/payments/AdminPager";
import {
  ActionButton,
  fieldClass,
  Notice,
  panelClass,
  PaymentLoading,
} from "@/components/payments/ui";
import { AdminOrders } from "@/components/payments/AdminOrders";
import { AdminStatements } from "@/components/payments/AdminStatements";
import { AdminSettings } from "@/components/payments/AdminSettings";
import { AdminTransactions } from "@/components/payments/AdminTransactions";

export function AdminPaymentsWorkspace({
  sectionOverride,
}: { sectionOverride?: "plans" | "banks" } = {}) {
  const searchParams = useSearchParams();
  const section =
    sectionOverride || getAdminPaymentSection(searchParams.get("section"));
  return <AdminPaymentSectionWorkspace key={section} section={section} />;
}

function AdminPaymentSectionWorkspace({
  section,
}: {
  section: AdminPaymentSection;
}) {
  const [query, setQuery] = useState<AdminPaymentQuery>({
    orderPage: 1,
    statementPage: 1,
    transactionPage: 1,
    auditPage: 1,
    pageSize: 25,
    orderStatus: "all",
    orderSearch: "",
    statementStatus: "all",
    transactionStatus: "unclaimed",
    transactionSearch: "",
  });
  const queryString = new URLSearchParams(
    Object.entries({ ...query, view: section })
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => [key, String(value)]),
  ).toString();
  const { data, error, loading, refreshing, refresh } =
    usePaymentData<AdminPaymentSummary>(true, queryString,
      useAdminInitialData<AdminPaymentSummary>(`payments:${section}`));
  const changeQuery = (change: Partial<AdminPaymentQuery>) =>
    setQuery((previous) => ({ ...previous, ...change }));
  if (loading) return <PaymentLoading />;
  if (!data)
    return (
      <div dir="rtl" className="mx-auto max-w-2xl space-y-4 p-6">
        <h1 className="font-display text-xl font-bold text-text-primary">
          إدارة المدفوعات
        </h1>
        <Notice error>{error}</Notice>
        <ActionButton onClick={() => void refresh()}>
          إعادة المحاولة
        </ActionButton>
        <Link href="/admin" className="ms-4 text-sm text-primary-400 underline">
          العودة للإدارة
        </Link>
      </div>
    );
  const metrics = [
    { label: "تحتاج مراجعة إيصال", value: data.metrics.review },
    { label: "بانتظار كشف الحساب", value: data.metrics.awaiting },
    { label: "اختلافات تحتاج متابعة", value: data.metrics.flagged },
    { label: "تمت مطابقتها", value: data.metrics.matched },
  ];
  return (
    <div dir="rtl" className="admin-page space-y-6">
      <PageHeading
        eyebrow="دفعة / الإدارة"
        title={
          {
            orders: "طلبات الدفع",
            statements: "الكشوف والمطابقة",
            settings: "إعدادات الدفع",
            plans: "الخطط والأسعار",
            banks: "الحسابات البنكية",
            audit: "سجل المدفوعات",
          }[section]
        }
        description={
          section === "plans"
            ? "إدارة سعر الاشتراك والحصص اليومية للطلاب."
            : section === "banks"
              ? "إدارة حسابات الاستلام وقواعد التحقق من الإيصالات."
              : "مراجعة الإيصالات، مطابقة الكشوف، ومتابعة وصول التحويلات."
        }
        tone={
          section === "plans"
            ? "yellow"
            : section === "banks" || section === "statements"
              ? "blue"
              : "peach"
        }
      >
        <ActionButton
          secondary
          busy={refreshing}
          onClick={() => void refresh()}
        >
          تحديث البيانات
        </ActionButton>
      </PageHeading>
      {error && <Notice error>{error}</Notice>}
      {["orders", "statements"].includes(section) && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {metrics.map((metric) => (
            <div
              key={metric.label}
              className="rounded-xl border border-border bg-bg-card p-4"
            >
              <p className="font-display text-2xl font-bold text-text-primary">
                {metric.value}
              </p>
              <p className="mt-2 text-xs leading-6 text-text-secondary">
                {metric.label}
              </p>
            </div>
          ))}
        </div>
      )}
      {section === "orders" && (
        <AdminOrders
          data={data}
          refresh={refresh}
          query={query}
          onQueryChange={changeQuery}
          busy={refreshing}
        />
      )}
      {section === "statements" && (
        <>
          <div className="flex items-center gap-3">
            <label
              htmlFor="statement-status"
              className="text-sm text-text-secondary"
            >
              حالة الكشف
            </label>
            <select
              id="statement-status"
              className={`${fieldClass} max-w-xs`}
              value={query.statementStatus}
              disabled={refreshing}
              onChange={(event) =>
                changeQuery({
                  statementStatus: event.target
                    .value as AdminPaymentQuery["statementStatus"],
                  statementPage: 1,
                })
              }
            >
              <option value="all">جميع الكشوف</option>
              <option value="uploaded">تم الرفع</option>
              <option value="preview">مسودات للمراجعة</option>
              <option value="confirmed">معتمدة</option>
            </select>
          </div>
          <AdminStatements
            accounts={data.accounts}
            statements={data.statements}
            refresh={refresh}
          />
          <AdminPager
            pagination={data.pagination?.statements}
            onPage={(statementPage) => changeQuery({ statementPage })}
            busy={refreshing}
          />
          <AdminTransactions
            data={data}
            query={query}
            onQueryChange={changeQuery}
            busy={refreshing}
          />
        </>
      )}
      {["settings", "plans", "banks"].includes(section) && (
        <AdminSettings
          mode={
            section === "plans" ? "plan" : section === "banks" ? "banks" : "all"
          }
          plan={data.plan}
          accounts={data.accounts}
          refresh={refresh}
        />
      )}
      {section === "audit" && (
        <section className={panelClass}>
          <h2 className="mb-4 font-display text-lg font-bold text-text-primary">
            سجل قرارات المدفوعات
          </h2>
          <p className="mb-4 text-sm leading-7 text-text-secondary">
            الإجراء والمسؤول والسبب محفوظة للرجوع إليها عند مراجعة أي تغيير.
          </p>
          {!data.audit.length ? (
            <p className="py-6 text-center text-sm text-text-secondary">
              لا توجد إجراءات مسجلة حتى الآن.
            </p>
          ) : (
            <ol className="divide-y divide-border">
              {data.audit.map((event) => (
                <li key={event.id} className="space-y-2 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium text-text-primary">
                      {event.action}
                    </p>
                    <time
                      dateTime={event.created_at}
                      className="text-xs text-text-secondary"
                    >
                      {dateTime(event.created_at)}
                    </time>
                  </div>
                  <p className="text-xs leading-6 text-text-secondary">
                    المسؤول:{" "}
                    <bdi className="break-all">
                      {event.actor_id || "النظام"}
                    </bdi>
                  </p>
                  {event.order_id && (
                    <p className="text-xs text-text-secondary">
                      الطلب: <bdi className="break-all">{event.order_id}</bdi>
                    </p>
                  )}
                  {event.reason && (
                    <p className="text-sm leading-7 text-text-primary">
                      {event.reason}
                    </p>
                  )}
                  <details className="text-xs text-text-secondary">
                    <summary className="cursor-pointer">تفاصيل التغيير</summary>
                    <pre
                      dir="ltr"
                      className="mt-2 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-bg-raised p-3"
                    >
                      {JSON.stringify(event.data || {}, null, 2)}
                    </pre>
                  </details>
                </li>
              ))}
            </ol>
          )}
          <AdminPager
            pagination={data.pagination?.audit}
            onPage={(auditPage) => changeQuery({ auditPage })}
            busy={refreshing}
          />
        </section>
      )}
    </div>
  );
}
