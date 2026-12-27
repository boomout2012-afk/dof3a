"use client";

import { useState } from "react";
import type { AdminPaymentQuery, AdminPaymentSummary, PaymentOrder, PaymentReceipt } from "@/lib/payments/types";
import { bankNames, dateTime, money, paymentRequest } from "./client";
import { ActionButton, fieldClass, Notice, panelClass, StatusBadge } from "./ui";
import { AdminPager } from "./AdminPager";
import { AdminReviewDialog, decisionNames, type ReviewDecision } from "./AdminReviewDialog";
import { paymentReasonLabel, paymentReasonLabels } from "@/lib/payments/reasons";

function EvidenceImage({ url }: { url: string }) {
  // Private, short-lived evidence must bypass the public image optimizer.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="إيصال الدفع المرفوع للمراجعة" className="max-h-96 w-full rounded-xl border border-border bg-white object-contain" />;
}

function ReferenceTimeline({ receipt }: { receipt: PaymentReceipt }) {
  const timeline = receipt.fields?.reference_chronology;
  if (!timeline) return null;
  const anchors = [
    ["أقرب رقم أصغر", timeline.lower],
    ["الرقم نفسه في كشف البنك", timeline.equal],
    ["أقرب رقم أكبر", timeline.higher],
  ] as const;
  return <section className="space-y-2 rounded-xl border border-border p-3 text-xs leading-6">
    <h4 className="font-medium text-text-primary">مقارنة رقم العملية بوقت التحويل</h4>
    <p className="text-text-secondary">{timeline.status === "consistent" ? "وقت التحويل متوافق مع ترتيب العمليات المؤكدة في كشف البنك." : paymentReasonLabel(timeline.reason || "reference_chronology_unavailable")}</p>
    <p className="text-text-secondary">رفع الإيصال: {dateTime(timeline.submitted_at)}. تُقبل التحويلات خلال 72 ساعة قبل الرفع.</p>
    <dl className="space-y-2">{anchors.filter(([, anchor]) => anchor).map(([label, anchor]) => <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-3"><dt className="text-text-muted">{label}</dt><dd className="min-w-0 w-full max-w-full text-text-primary sm:w-auto"><bdi dir="ltr" className="break-all font-mono">{anchor!.reference}</bdi><span className="block break-words sm:ms-2 sm:inline">{dateTime(anchor!.paid_at)}</span></dd></div>)}</dl>
  </section>;
}

export function AdminOrders({ data, refresh, query, onQueryChange, busy: loading = false }: { data: AdminPaymentSummary; refresh: () => Promise<void>; query: AdminPaymentQuery; onQueryChange: (change: Partial<AdminPaymentQuery>) => void; busy?: boolean }) {
  const [search, setSearch] = useState(query.orderSearch);
  const [transactionSearch, setTransactionSearch] = useState("");
  const [selected, setSelected] = useState<{ order: PaymentOrder; decision: ReviewDecision; receipt?: PaymentReceipt } | null>(null);
  const [document, setDocument] = useState<{ id: string; url: string } | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const orders = data.orders;
  function chooseReview(order: PaymentOrder, receipt: PaymentReceipt | undefined, decision: ReviewDecision) {
    if (decision === "match") {
      setTransactionSearch("");
      onQueryChange({ transactionStatus: "unclaimed", transactionAccountId: order.account_id, transactionSearch: "", transactionPage: 1 });
    }
    setSelected({ order, receipt, decision });
  }
  async function showReceipt(id: string) {
    setBusy(id); setError("");
    try { const result = await paymentRequest<{ url: string }>(true, { action: "file_url", receiptId: id }); setDocument({ id, url: result.url }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "تعذّر تحميل الإيصال."); }
    finally { setBusy(""); }
  }
  return <section className={`${panelClass} space-y-4`}><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-lg font-bold text-text-primary">طلبات الدفع</h2><span className="text-xs text-text-secondary">{data.pagination?.orders.total ?? orders.length} طلباً</span></div><form onSubmit={event => { event.preventDefault(); onQueryChange({ orderSearch: search, orderPage: 1 }); }} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]"><input aria-label="البحث برقم الطلب أو المستخدم أو العملية" className={fieldClass} value={search} onChange={event => setSearch(event.target.value)} placeholder="رقم الطلب، المستخدم، أو العملية" /><select aria-label="تصفية حالة الدفع" className={fieldClass} value={query.orderStatus} disabled={loading} onChange={event => onQueryChange({ orderStatus: event.target.value as AdminPaymentQuery["orderStatus"], orderPage: 1 })}><option value="all">جميع الحالات</option><option value="needs_review">تحتاج مراجعة إيصال</option><option value="processing">جارٍ الفحص</option><option value="awaiting_statement">بانتظار كشف الحساب</option><option value="flagged">اختلافات تحتاج متابعة</option><option value="matched">تمت المطابقة</option><option value="rejected">مرفوضة</option></select><ActionButton type="submit" busy={loading}>بحث</ActionButton></form><p className="text-xs text-text-secondary">البحث في جميع الطلبات برقم العملية أو المعرّف الكامل للطلب أو المستخدم.</p>{error && <Notice error>{error}</Notice>}
    {!orders.length && <p className="py-8 text-center text-sm text-text-secondary">لا توجد طلبات بهذه المعايير.</p>}
    <div className="space-y-4">{orders.map(order => {
      const receipts = data.receipts.filter(item => item.order_id === order.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
      const receipt = receipts[0];
      const fields = receipt?.fields;
      const grant = data.grants?.find(item => item.order_id === order.id);
      const grantStatus = grant ? grant.revoked_at ? "revoked" : Date.parse(grant.starts_at) > Date.now() ? "scheduled" : Date.parse(grant.expires_at) <= Date.now() ? "expired" : "active" : null;
      const accessActions: ReviewDecision[] = grant ? [grant.revoked_at ? "restore" : "revoke"] : [];
      const actions: ReviewDecision[] = order.status === "accepted" ? [...accessActions, "match", ...(data.matches.some(match => match.order_id === order.id) ? ["unmatch" as const] : [])] : ["accept", "request_evidence", "reject"];
      return <article key={order.id} className="overflow-hidden rounded-xl border border-border"><div className="space-y-4 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-medium text-text-primary">{money(order.snapshot.price_minor)} · {bankNames[order.snapshot.bank]}</p><p className="mt-1 text-xs text-text-secondary">{dateTime(order.created_at)}</p></div><div className="flex flex-wrap gap-2"><StatusBadge value={order.status} /><StatusBadge value={order.reconciliation_status} /></div></div><dl className="grid gap-3 text-xs sm:grid-cols-2"><div><dt className="text-text-muted">الطلب</dt><dd dir="ltr" className="mt-1 break-all text-right font-mono text-text-primary">{order.id}</dd></div><div><dt className="text-text-muted">المستخدم</dt>{order.user_id ? <dd dir="ltr" className="mt-1 break-all text-right font-mono text-text-primary">{order.user_id}</dd> : <dd className="mt-1 text-text-secondary">حساب محذوف</dd>}</div></dl>
        {grant && <div className="flex flex-wrap items-center gap-2 text-xs text-text-secondary"><span>الوصول:</span><StatusBadge value={grantStatus} /><span>{dateTime(grant.starts_at)} — {dateTime(grant.expires_at)}</span></div>}
        {!!order.flags.length && <Notice error><p className="font-medium">أسباب المتابعة</p><ul className="list-inside list-disc">{paymentReasonLabels(order.flags).map(reason => <li key={reason}>{reason}</li>)}</ul><p className="mt-1">لا تؤدي هذه الملاحظات وحدها إلى إيقاف الاشتراك.</p></Notice>}
        {receipt && <div className="grid items-start gap-4 lg:grid-cols-2"><div className="space-y-3 rounded-xl bg-bg-raised p-3"><h3 className="text-sm font-medium text-text-primary">قراءة أحدث إيصال</h3><StatusBadge value={receipt.status} /><dl className="grid grid-cols-2 gap-3 text-xs">{[["رقم العملية", fields?.transaction_reference], ["الحساب المستلم", fields?.destination_account], ["المبلغ", money(fields?.amount_minor)], ["وقت التحويل", dateTime(fields?.paid_at)], ["العملة", fields?.currency], ["حالة البنك", fields?.status]].map(([label, value]) => <div key={label}><dt className="text-text-muted">{label}</dt><dd className="mt-1 break-all text-text-primary">{value || "غير واضح"}</dd></div>)}</dl>{!!receipt.reasons?.length && <div className="text-xs leading-6 text-text-secondary"><p className="font-medium text-text-primary">أسباب المراجعة</p><ul className="list-inside list-disc">{paymentReasonLabels(receipt.reasons).map(reason => <li key={reason}>{reason}</li>)}</ul></div>}<ReferenceTimeline receipt={receipt} /></div><div className="space-y-3">{receipts.map(item => <div key={item.id} className="flex flex-wrap items-center gap-2"><ActionButton secondary busy={busy === item.id} onClick={() => void showReceipt(item.id)}>عرض الإيصال</ActionButton><span className="text-xs text-text-secondary">{dateTime(item.created_at)}</span></div>)}{document && receipts.some(item => item.id === document.id) && <div className="space-y-2"><a href={document.url} target="_blank" rel="noopener noreferrer" className="text-xs text-primary-400 underline">فتح الصورة بالحجم الكامل (رابط مؤقت)</a><EvidenceImage url={document.url} /></div>}</div></div>}
        <div className="flex flex-wrap gap-2 border-t border-border pt-4">{actions.map(decision => <ActionButton key={decision} secondary danger={decision === "revoke"} disabled={loading} onClick={() => chooseReview(order, receipt, decision)}>{decisionNames[decision]}</ActionButton>)}</div>
      </div></article>;
    })}</div>
    <AdminPager pagination={data.pagination?.orders} onPage={orderPage => onQueryChange({ orderPage })} busy={loading} />
    {selected && <AdminReviewDialog {...selected} transactions={data.transactions.filter(transaction => !data.matches.some(match => match.transaction_id === transaction.id && match.order_id !== selected.order.id))} loadingTransactions={loading} transactionControls={<div className="space-y-3"><div className="flex gap-2"><input className={fieldClass} aria-label="البحث في جميع الإيداعات برقم العملية" placeholder="رقم العملية" value={transactionSearch} onChange={event => setTransactionSearch(event.target.value)} /><ActionButton secondary busy={loading} onClick={() => onQueryChange({ transactionSearch, transactionPage: 1 })}>بحث</ActionButton></div><AdminPager pagination={data.pagination?.transactions} onPage={transactionPage => onQueryChange({ transactionPage })} busy={loading} /></div>} onClose={() => setSelected(null)} onSaved={refresh} />}
  </section>;
}
