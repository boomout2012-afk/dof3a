"use client";

import { useState } from "react";
import type { PaymentOrder, PaymentReceipt, SubscriptionStatus } from "@/lib/payments/types";
import { bankNames, dateTime, money, paymentRequest } from "./client";
import { ActionButton, Notice, panelClass, StatusBadge } from "./ui";
import { ReceiptUpload } from "./ReceiptUpload";
import { paymentReasonLabels } from "@/lib/payments/reasons";

export function PaymentHistory({ orders, receipts, subscription, refresh }: { orders: PaymentOrder[]; receipts: PaymentReceipt[]; subscription: SubscriptionStatus; refresh: () => Promise<void> }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [documentUrl, setDocumentUrl] = useState<{ receiptId: string; url: string } | null>(null);
  async function receiptAction(receiptId: string, action: "process_receipt" | "file_url") {
    setBusy(receiptId); setError("");
    try {
      const response = await paymentRequest<{ url?: string }>(false, { action, receiptId });
      if (response.url) setDocumentUrl({ receiptId, url: response.url });
      else await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "تعذّر إكمال الطلب."); }
    finally { setBusy(null); }
  }
  return <section className={panelClass} aria-labelledby="payment-history-heading">
    <div className="mb-4 flex items-center justify-between gap-3"><h2 id="payment-history-heading" className="font-display text-lg font-bold text-text-primary">سجل المدفوعات</h2><ActionButton secondary onClick={() => void refresh()}>تحديث</ActionButton></div>
    {error && <Notice error>{error}</Notice>}
    {!orders.length ? <p className="py-6 text-center text-sm leading-7 text-text-secondary">لا توجد مدفوعات حتى الآن. ستظهر هنا إيصالاتك وحالة اشتراكك.</p> : <div className="divide-y divide-border">{orders.map(order => {
      const receipt = receipts.filter(item => item.order_id === order.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      const grant = subscription.grants.find(item => item.order_id === order.id);
      const expired = Date.parse(order.replacement_expires_at || order.expires_at) < Date.now();
      const canUpload = !["accepted", "processing", "rejected"].includes(order.status) && !expired;
      const reviewReasons = paymentReasonLabels([...(receipt?.reasons || []), ...order.flags]);
      return <article key={order.id} className="space-y-3 py-5 first:pt-0">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-medium text-text-primary">{money(order.snapshot.price_minor)} <span className="text-xs font-normal text-text-secondary">/ {order.snapshot.duration_days} يوماً</span></p><p className="mt-1 text-xs leading-6 text-text-secondary">{bankNames[order.snapshot.bank]} · {dateTime(order.created_at)}</p></div><div className="flex flex-wrap gap-2"><StatusBadge value={order.status} />{order.status === "accepted" && <StatusBadge value={order.reconciliation_status} />}{grant?.revoked_at && <StatusBadge value="revoked" />}</div></div>
        <p className="text-xs leading-6 text-text-secondary">{order.status === "accepted" ? grant?.revoked_at ? "أوقف مسؤول المدفوعات هذا الاشتراك. راجع حالة طلبك مع الدعم." : order.reconciliation_status === "matched" ? "تم تأكيد التحويل بمطابقته مع كشف البنك." : "اشتراكك مفعّل مبدئياً. نؤكد وصول المبلغ عند مراجعة كشف البنك." : order.status === "needs_review" ? "يحتاج الإيصال مراجعة من فريق المدفوعات. احتفظ بإثبات التحويل." : order.status === "processing" ? "جارٍ فحص الإيصال. حدّث الحالة بعد قليل، أو أعد الفحص إذا توقف الاتصال." : expired ? "انتهت مهلة هذا الطلب. إذا كنت قد حوّلت المبلغ، تواصل مع الدعم قبل إجراء تحويل جديد." : "ارفع إيصال التحويل المرتبط بهذا الطلب خلال 24 ساعة من إنشائه."}</p>
        {!!reviewReasons.length && <div className="rounded-xl border border-border p-3 text-xs leading-6 text-text-secondary"><p className="font-medium text-text-primary">ملاحظات المراجعة</p><ul className="mt-1 list-inside list-disc space-y-1">{reviewReasons.map(reason => <li key={reason}>{reason}</li>)}</ul></div>}
        {receipt?.fields && <dl className="grid grid-cols-2 gap-2 rounded-xl bg-bg-raised p-3 text-xs"><div><dt className="text-text-muted">رقم العملية</dt><dd dir="ltr" className="mt-1 break-all text-right text-text-primary">{receipt.fields.transaction_reference || "غير واضح"}</dd></div><div><dt className="text-text-muted">المبلغ المقروء</dt><dd className="mt-1 text-text-primary">{money(receipt.fields.amount_minor)}</dd></div><div><dt className="text-text-muted">وقت التحويل</dt><dd className="mt-1 text-text-primary">{dateTime(receipt.fields.paid_at)}</dd></div><div><dt className="text-text-muted">رفع الإيصال</dt><dd className="mt-1 text-text-primary">{dateTime(receipt.created_at)}</dd></div></dl>}
        <div className="flex flex-wrap gap-2">{receipt && <ActionButton secondary busy={busy === receipt.id} onClick={() => void receiptAction(receipt.id, "file_url")}>عرض الإيصال</ActionButton>}{receipt && ["processing", "failed", "uploaded"].includes(receipt.status) && <ActionButton secondary busy={busy === receipt.id} onClick={() => void receiptAction(receipt.id, "process_receipt")}>إعادة الفحص</ActionButton>}{canUpload && <ActionButton secondary onClick={() => setExpanded(expanded === order.id ? null : order.id)}>{expanded === order.id ? "إغلاق الرفع" : receipt ? "رفع إيصال بديل" : "رفع الإيصال"}</ActionButton>}</div>
        {documentUrl && documentUrl.receiptId === receipt?.id && <a href={documentUrl.url} target="_blank" rel="noopener noreferrer" className="inline-block text-sm text-primary-400 underline">فتح الإيصال برابط خاص مؤقت</a>}
        {expanded === order.id && canUpload && <ReceiptUpload key={order.id} orderId={order.id} onComplete={async () => { await refresh(); setExpanded(null); }} />}
      </article>;
    })}</div>}
  </section>;
}
