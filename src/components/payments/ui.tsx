"use client";

import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { AlertCircle, Loader2, X } from "lucide-react";

export const fieldClass = "w-full min-w-0 rounded-xl border border-border bg-bg-raised px-3 py-2.5 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50";
export const panelClass = "rounded-2xl border border-border bg-bg-card p-4 sm:p-6";

export function ActionButton({ children, busy, secondary, danger, className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean; secondary?: boolean; danger?: boolean }) {
  return <button type="button" {...props} disabled={props.disabled || busy} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:cursor-not-allowed disabled:opacity-50 ${danger ? "border border-error/40 text-error hover:bg-error/10" : secondary ? "border border-border bg-bg-raised text-text-primary hover:bg-bg-hover" : "bg-primary-600 text-white hover:bg-primary-700"} ${className}`}>
    {busy && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}{children}
  </button>;
}

export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <div role={error ? "alert" : "status"} className={`flex items-start gap-2 rounded-xl border p-3 text-sm leading-7 ${error ? "border-error/30 bg-error/5 text-text-primary" : "border-primary-500/20 bg-primary-500/5 text-text-secondary"}`}><AlertCircle aria-hidden="true" className={`mt-1 h-4 w-4 shrink-0 ${error ? "text-error" : "text-primary-400"}`} /><div className="min-w-0 break-words">{children}</div></div>;
}

const labels: Record<string, string> = {
  pending: "بانتظار الإيصال", awaiting_receipt: "بانتظار الإيصال", processing: "جارٍ الفحص", uploaded: "تم الرفع", accepted: "مقبول مبدئياً", needs_review: "قيد المراجعة", rejected: "لم يُقبل", awaiting_statement: "بانتظار كشف الحساب", matched: "تمت المطابقة", flagged: "يحتاج متابعة", active: "مفعّل", scheduled: "مجدول", expired: "منتهٍ", revoked: "موقوف", free: "مجاني", premium: "مميز", failed: "تعذّر الفحص", draft: "مسودة للمراجعة", ready: "جاهز للمراجعة", confirmed: "تم اعتماد الكشف", success: "تحويل ناجح", debit: "خصم", reversal: "عكس حركة", awaiting_evidence: "بانتظار الأدلة",
};

export function StatusBadge({ value }: { value?: string | null }) {
  const good = ["accepted", "matched", "active", "confirmed", "premium", "success"].includes(value || "");
  const bad = ["rejected", "flagged", "revoked", "failed", "reversal"].includes(value || "");
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-medium ${good ? "border-success/30 bg-success/10 text-text-primary" : bad ? "border-error/30 bg-error/10 text-text-primary" : "border-border bg-bg-raised text-text-secondary"}`}>{labels[value || ""] || value || "—"}</span>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="block space-y-1.5 text-sm text-text-secondary"><span>{label}</span>{children}{hint && <span className="block text-xs leading-6 text-text-muted">{hint}</span>}</label>;
}

export function PaymentLoading() {
  return <div className="space-y-4 p-6" role="status" aria-label="جارٍ تحميل المدفوعات"><div className="h-8 w-40 animate-pulse rounded-xl bg-bg-raised" /><div className="h-64 animate-pulse rounded-2xl bg-bg-raised" /><span className="sr-only">جارٍ التحميل</span></div>;
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);
  return <dialog ref={dialog} dir="rtl" aria-labelledby="payment-dialog-title" onCancel={event => { event.preventDefault(); onClose(); }} className="m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-xl overflow-y-auto rounded-2xl border border-border bg-bg-card p-5 text-text-primary backdrop:bg-black/60">
    <div className="mb-5 flex items-start justify-between gap-3"><h2 id="payment-dialog-title" className="font-display text-lg font-bold">{title}</h2><button type="button" aria-label="إغلاق" onClick={onClose} className="rounded-lg p-2 hover:bg-bg-hover focus-visible:ring-2 focus-visible:ring-primary-500"><X className="h-5 w-5" /></button></div>{children}
  </dialog>;
}
