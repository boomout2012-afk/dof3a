"use client";

import { useState, type FormEvent } from "react";
import { ImagePlus, LockKeyhole } from "lucide-react";
import Link from "next/link";
import { paymentRequest, uploadEvidence, type SignedUpload } from "./client";
import { ActionButton, Notice } from "./ui";

export function ReceiptUpload({ orderId, onComplete }: { orderId: string; onComplete: () => Promise<void> }) {
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const [receiptId, setReceiptId] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file || !consent || busy) return;
    setError(""); setBusy(true);
    try {
      if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 5 * 1024 * 1024 || file.size === 0) throw new Error("اختر صورة JPEG أو PNG بحجم لا يزيد عن 5 ميغابايت.");
      let processingId = receiptId;
      if (!processingId) {
        setStage("جارٍ رفع الإيصال…");
        const ticket = await paymentRequest<SignedUpload>(false, { action: "start_receipt", orderId, fileName: file.name, mimeType: file.type, size: file.size });
        await uploadEvidence(ticket, file);
        processingId = ticket.receiptId!; setReceiptId(processingId);
      }
      setStage("جارٍ قراءة الإيصال والتحقق من بيانات التحويل…");
      await paymentRequest(false, { action: "process_receipt", receiptId: processingId });
      setStage("اكتمل فحص الإيصال. تظهر النتيجة في سجل المدفوعات.");
      await onComplete();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "تعذّر فحص الإيصال."); setStage(""); }
    finally { setBusy(false); }
  }

  return <form onSubmit={submit} className="space-y-4">
    <p className="text-sm leading-7 text-text-secondary">يمكنك رفع إيصال تحويل أُجري خلال آخر 72 ساعة (3 أيام)، حتى لو كان التحويل قبل إنشاء هذا الطلب. ارفع الإيصال قبل انتهاء مهلة الطلب.</p>
    <label className="block rounded-xl border border-dashed border-primary-500/40 bg-primary-500/5 p-4 focus-within:ring-2 focus-within:ring-primary-500">
      <span className="mb-2 flex items-center gap-2 text-sm font-medium text-text-primary"><ImagePlus aria-hidden="true" className="h-5 w-5 text-primary-400" />صورة إيصال التحويل الأصلية</span>
      <span className="mb-3 block text-xs leading-6 text-text-secondary">أظهر رقم العملية، الحساب المستلم، المبلغ والتاريخ بوضوح. JPEG أو PNG، حتى 5 ميغابايت.</span>
      <input type="file" accept="image/jpeg,image/png" disabled={busy} onChange={event => { setFile(event.target.files?.[0] || null); setReceiptId(null); setError(""); setStage(""); }} className="block w-full min-w-0 text-xs text-text-secondary file:me-3 file:rounded-lg file:border-0 file:bg-bg-raised file:px-3 file:py-2 file:text-text-primary" />
    </label>
    <div className="flex items-start gap-2 text-xs leading-6 text-text-secondary"><LockKeyhole aria-hidden="true" className="mt-1 h-4 w-4 shrink-0" /><p>يُحفظ الإيصال بشكل خاص، ويُرسل إلى خدمة Google Gemini المدفوعة لاستخراج بيانات الدفع. يراجعه فريق المدفوعات عند الحاجة. <Link href="/privacy" className="text-primary-400 underline">سياسة الخصوصية</Link></p></div>
    <label className="flex cursor-pointer items-start gap-2 text-sm leading-7 text-text-primary"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} disabled={busy} className="mt-2 h-4 w-4 accent-primary-600" /><span>أوافق على معالجة الإيصال للتحقق من الدفع، وأؤكد صحة التحويل.</span></label>
    {error && <Notice error>{error}</Notice>}{stage && <Notice>{stage}</Notice>}
    <ActionButton type="submit" busy={busy} disabled={!file || !consent} className="w-full">{receiptId ? "إعادة فحص الإيصال" : "رفع الإيصال وتفعيل الاشتراك"}</ActionButton>
  </form>;
}
