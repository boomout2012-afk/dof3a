"use client";
import { useState } from "react";
import Link from "next/link";
import { AdminPage, LoadState, Pager, useAdminData } from "./shared";
import { dateTime } from "@/components/payments/client";
type Event = {
  id: string;
  actor_id: string;
  action: string;
  reason: string;
  created_at: string;
  before_state: unknown;
  after_state: unknown;
};
const names: Record<string, string> = {
  owner_bootstrapped: "إعداد مدير الموقع",
};
export function AdminAudit() {
  const [page, setPage] = useState(1);
  const { data, error, loading, refresh } = useAdminData<{
    rows: Event[];
    total: number;
  }>("audit?page=" + page);
  return (
    <AdminPage
      title="سجل الإدارة"
      description="سجل الأحداث الإدارية المسجلة، مع سبب كل تغيير."
    >
      <Link
        href="/admin/payments?section=audit"
        className="secondary-button mb-6"
      >
        افتح سجل قرارات المدفوعات
      </Link>
      <LoadState {...{ loading, error }} retry={refresh} />
      {data && (
        <section className="admin-panel">
          {!data.rows.length && (
            <p className="admin-empty">لا توجد تغييرات إدارية مسجلة بعد.</p>
          )}
          <ol>
            {data.rows.map((e) => (
              <li key={e.id} className="py-5 border-b border-border">
                <div className="flex justify-between flex-wrap gap-3">
                  <strong>{names[e.action] || e.action}</strong>
                  <time className="text-xs text-text-secondary">
                    {dateTime(e.created_at)}
                  </time>
                </div>
                <p className="my-3">{e.reason}</p>
                <p className="text-xs text-text-muted break-all">
                  معرّف المسؤول: {e.actor_id}
                </p>
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer">تفاصيل التغيير</summary>
                  <pre
                    dir="ltr"
                    className="overflow-auto p-4 bg-bg-raised rounded-xl text-xs"
                  >
                    {JSON.stringify(
                      { before: e.before_state, after: e.after_state },
                      null,
                      2,
                    )}
                  </pre>
                </details>
              </li>
            ))}
          </ol>
          <Pager page={page} total={data.total} onChange={setPage} />
        </section>
      )}
    </AdminPage>
  );
}
