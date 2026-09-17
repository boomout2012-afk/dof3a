"use client";
import { useState } from "react";
import Link from "next/link";
import { AdminPage, LoadState, useAdminData, Pager } from "./shared";
import {
  ActionButton,
  fieldClass,
  StatusBadge,
} from "@/components/payments/ui";
import { dateTime, money } from "@/components/payments/client";
type Student = {
  id: string;
  email: string;
  full_name: string;
  premium: boolean;
  expires_at: string | null;
};
type Detail = {
  email: string;
  name: string;
  grants: {
    id: string;
    starts_at: string;
    expires_at: string;
    revoked_at: string | null;
    limits: Record<string, number>;
  }[];
  orders: {
    id: string;
    status: string;
    reconciliation_status: string;
    created_at: string;
    snapshot: { price_minor: number };
  }[];
  usage: { feature: string; count: number; usage_date: string }[];
};
export function Students() {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState("");
  const state = useAdminData<{ rows: Student[]; total: number }>(
    `students?page=${page}&search=${encodeURIComponent(filter)}`,
  );
  return (
    <AdminPage
      title="الطلاب والاشتراكات"
      description="ابحث عن الطالب وتابع خطته ومدفوعاته واستخدامه، دون الاطلاع على محادثاته الخاصة."
    >
      <form
        className="admin-search"
        onSubmit={(e) => {
          e.preventDefault();
          setFilter(search);
          setPage(1);
          setSelected("");
        }}
      >
        <input
          aria-label="ابحث عن طالب"
          className={fieldClass}
          placeholder="اسم الطالب أو بريده الإلكتروني"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <ActionButton type="submit">بحث</ActionButton>
      </form>
      <LoadState
        loading={state.loading}
        error={state.error}
        retry={state.refresh}
      />
      {state.data && (
        <div className="admin-panel">
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>الطالب</th>
                  <th>الخطة</th>
                  <th>انتهاء الاشتراك</th>
                  <th>التفاصيل</th>
                </tr>
              </thead>
              <tbody>
                {state.data.rows.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <strong>{s.full_name || "طالب"}</strong>
                      <bdi className="block text-xs text-text-secondary">
                        {s.email}
                      </bdi>
                    </td>
                    <td>
                      <StatusBadge value={s.premium ? "premium" : "free"} />
                    </td>
                    <td>{s.expires_at ? dateTime(s.expires_at) : "—"}</td>
                    <td>
                      <ActionButton secondary onClick={() => setSelected(s.id)}>
                        عرض الطالب
                      </ActionButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!state.data.rows.length && (
            <p className="admin-empty">لم نعثر على طلاب بهذه البيانات.</p>
          )}
          <Pager page={page} total={state.data.total} onChange={setPage} />
        </div>
      )}
      {selected && (
        <StudentDetail
          key={selected}
          id={selected}
          close={() => setSelected("")}
        />
      )}
    </AdminPage>
  );
}
function StudentDetail({ id, close }: { id: string; close: () => void }) {
  const { data, error, loading, refresh } = useAdminData<Detail>(
    "students?id=" + id,
  );
  return (
    <section className="admin-panel mt-6">
      <div className="flex justify-between gap-4">
        <h2>تفاصيل الطالب</h2>
        <ActionButton secondary onClick={close}>
          إغلاق التفاصيل
        </ActionButton>
      </div>
      <LoadState {...{ loading, error }} retry={refresh} />
      {data && (
        <>
          <p className="font-bold">{data.name}</p>
          <bdi>{data.email}</bdi>
          <h3 className="mt-6 font-bold">الاشتراكات · آخر 100 منحة</h3>
          {!data.grants.length ? (
            <p className="admin-empty">لا توجد اشتراكات مدفوعة.</p>
          ) : (
            data.grants.map((g) => (
              <div className="admin-action-row" key={g.id}>
                <span>
                  {dateTime(g.starts_at)} — {dateTime(g.expires_at)}
                </span>
                <StatusBadge
                  value={
                    g.revoked_at
                      ? "revoked"
                      : Date.parse(g.expires_at) <= Date.now()
                        ? "expired"
                        : Date.parse(g.starts_at) > Date.now()
                          ? "scheduled"
                          : "active"
                  }
                />
              </div>
            ))
          )}
          <h3 className="mt-6 font-bold">آخر 25 طلب دفع</h3>
          {data.orders.map((o) => (
            <div key={o.id} className="admin-action-row">
              <span>
                {dateTime(o.created_at)} · {money(o.snapshot.price_minor)}
              </span>
              <StatusBadge value={o.status} />
            </div>
          ))}
          <Link
            href="/admin/payments?section=orders"
            className="inline-block my-4 text-primary-400 underline"
          >
            إدارة الإيصالات وقرارات الاشتراك
          </Link>
          <h3 className="font-bold">الاستخدام الأخير · حتى 21 سجلاً</h3>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>اليوم بتوقيت السودان</th>
                  <th>الأداة</th>
                  <th>الاستخدام</th>
                </tr>
              </thead>
              <tbody>
                {data.usage.map((u) => (
                  <tr key={u.feature + u.usage_date}>
                    <td>{u.usage_date}</td>
                    <td>
                      {{
                        chat: "المحادثات",
                        quiz: "الاختبارات",
                        guide: "الملخصات",
                      }[u.feature] || u.feature}
                    </td>
                    <td>{u.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
