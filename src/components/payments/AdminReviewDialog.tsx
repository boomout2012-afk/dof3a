"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { BankTransaction, PaymentOrder, PaymentReceipt } from "@/lib/payments/types";
import { dateTime, khartoumISO, localInput, money, paymentRequest } from "./client";
import { ActionButton, Field, fieldClass, Modal, Notice } from "./ui";

export type ReviewDecision = "accept" | "reject" | "request_evidence" | "revoke" | "restore" | "match" | "unmatch";
export const decisionNames: Record<ReviewDecision, string> = { accept: "قبول الإيصال وتفعيل الاشتراك", reject: "رفض الإيصال", request_evidence: "طلب إيصال بديل", revoke: "إيقاف اشتراك هذا الطلب", restore: "استعادة اشتراك هذا الطلب", match: "ربط بحركة بنكية", unmatch: "إلغاء المطابقة" };

export function AdminReviewDialog({ order, receipt, decision, transactions, transactionControls, loadingTransactions = false, onClose, onSaved }: { order: PaymentOrder; receipt?: PaymentReceipt; decision: ReviewDecision; transactions: BankTransaction[]; transactionControls?: ReactNode; loadingTransactions?: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState(receipt?.fields?.transaction_reference || order.transaction_reference || "");
  const [amount, setAmount] = useState(receipt?.fields?.amount_minor != null ? String(receipt.fields.amount_minor / 100) : "");
  const [destination, setDestination] = useState(receipt?.fields?.destination_account || "");
  const [paidAt, setPaidAt] = useState(localInput(receipt?.fields?.paid_at || order.paid_at));
  const [transactionId, setTransactionId] = useState("");
  useEffect(() => {
    if (transactionId && !transactions.some(transaction => transaction.id === transactionId)) setTransactionId("");
  }, [transactionId, transactions]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError("");
    try {
      if (decision === "match" || decision === "unmatch") await paymentRequest(true, { action: decision, orderId: order.id, ...(decision === "match" ? { transactionId } : {}), reason: reason.trim() });
      else {
        const result = await paymentRequest<{ order: PaymentOrder }>(true, { action: "review", orderId: order.id, decision, reason: reason.trim(), ...(decision === "accept" ? { fields: { transaction_reference: reference.trim(), amount_minor: Math.round(Number(amount) * 100), destination_account: destination.trim(), currency: "SDG", status: "success", paid_at: khartoumISO(paidAt) } } : {}) });
        if (decision === "accept" && result.order.status !== "accepted") { await onSaved(); throw new Error(`لم يُقبل الطلب. يحتاج مراجعة: ${result.order.flags.join("، ")}`); }
      }
      await onSaved(); onClose();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "تعذّر حفظ القرار."); }
    finally { setBusy(false); }
  }
  return <Modal title={decisionNames[decision]} onClose={() => { if (!busy) onClose(); }}><form onSubmit={submit} className="space-y-4"><p className="text-sm leading-7 text-text-secondary">الطلب <bdi className="break-all font-mono text-xs">{order.id}</bdi> · {money(order.snapshot.price_minor)}</p>
    {(decision === "revoke" || decision === "restore") && <Notice>{decision === "revoke" ? "سيُلغى الوصول الذي منحه هذا الشراء، مع الحفاظ على أي اشتراكات أخرى صالحة. يتطلب هذا القرار مراجعة الأدلة." : "ستُستعاد منحة الاشتراك المرتبطة بهذا الشراء ويُعاد حساب مدة الوصول."}</Notice>}
    {decision === "accept" && <><Notice>تحقق من الصورة أو البنك وأدخل بيانات مؤكدة. القبول اليدوي يمنح الاشتراك، لكنه لا يؤكد مطابقة كشف الحساب.</Notice><div className="grid gap-3 sm:grid-cols-2"><Field label="رقم العملية المؤكد"><input className={fieldClass} dir="ltr" value={reference} required onChange={event => setReference(event.target.value)} /></Field><Field label="المبلغ بالجنيه السوداني"><input className={fieldClass} type="number" min="0.01" step="0.01" value={amount} required onChange={event => setAmount(event.target.value)} /></Field><Field label="الحساب المستلم في الإيصال"><input className={fieldClass} dir="ltr" value={destination} required onChange={event => setDestination(event.target.value)} /></Field><Field label="وقت التحويل بتوقيت السودان"><input className={fieldClass} type="datetime-local" dir="ltr" value={paidAt} required onChange={event => setPaidAt(event.target.value)} /></Field></div></>}
    {decision === "match" && <>{transactionControls}<Field label="حركة الإيداع من الحساب نفسه" hint="يمنع الخادم ربط حركة سبق استخدامها. راجع المرجع والمبلغ قبل التأكيد."><select className={fieldClass} disabled={loadingTransactions} required value={transactionId} onChange={event => setTransactionId(event.target.value)}><option value="">اختر الحركة</option>{transactions.filter(item => item.account_id === order.account_id && item.status === "success").map(item => <option key={item.id} value={item.id}>{item.transaction_reference} · {money(item.amount_minor)} · {dateTime(item.paid_at)}</option>)}</select></Field></>}
    <Field label="سبب القرار" hint="يُحفظ مع اسم المسؤول وتاريخ الإجراء في سجل التدقيق."><textarea className={fieldClass} rows={3} required minLength={3} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} /></Field>{error && <Notice error>{error}</Notice>}<div className="flex flex-wrap gap-2"><ActionButton type="submit" busy={busy} disabled={reason.trim().length < 3 || (decision === "match" && loadingTransactions)} danger={["reject", "revoke", "unmatch"].includes(decision)}>تأكيد القرار</ActionButton><ActionButton secondary disabled={busy} onClick={onClose}>إلغاء</ActionButton></div></form></Modal>;
}
