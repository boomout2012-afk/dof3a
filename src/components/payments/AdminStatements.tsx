"use client";

import { useState, type FormEvent } from "react";
import { FileUp } from "lucide-react";
import type { PaymentBankAccount, PaymentStatement } from "@/lib/payments/types";
import { bankNames, dateTime, fileDigest, paymentRequest, uploadEvidence, type SignedUpload } from "./client";
import { ActionButton, Field, fieldClass, Notice, panelClass, StatusBadge } from "./ui";
import { StatementEditor } from "./StatementEditor";

export function AdminStatements({ accounts, statements, refresh }: { accounts: PaymentBankAccount[]; statements: PaymentStatement[]; refresh: () => Promise<void> }) {
  const [accountId, setAccountId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [editor, setEditor] = useState<PaymentStatement | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [document, setDocument] = useState<{ id: string; url: string } | null>(null);
  async function processStatement(id: string) {
    setBusy(id); setError(""); setMessage("جارٍ استخراج حركات الكشف…");
    try { const result = await paymentRequest<{ statement: PaymentStatement }>(true, { action: "process_statement", statementId: id }); setEditor(result.statement); await refresh(); setMessage(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "تعذّر قراءة الكشف."); setMessage(""); }
    finally { setBusy(""); }
  }
  async function upload(event: FormEvent) {
    event.preventDefault(); if (!file || !accountId || busy) return;
    setBusy("upload"); setError(""); setMessage("جارٍ رفع كشف الحساب الخاص…");
    try {
      if (file.size === 0 || file.size > 10 * 1024 * 1024 || !/\.(csv|xlsx|pdf)$/i.test(file.name)) throw new Error("اختر كشف CSV أو XLSX أو PDF بحجم لا يزيد عن 10 ميغابايت.");
      const mimeType = file.name.toLowerCase().endsWith(".csv") ? "text/csv" : file.name.toLowerCase().endsWith(".xlsx") ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf";
      const ticket = await paymentRequest<SignedUpload & { existing?: boolean; statement?: PaymentStatement }>(true, { action: "start_statement", accountId, fileName: file.name, mimeType, size: file.size, sha256: await fileDigest(file) });
      if (ticket.existing) {
        await refresh();
        if (ticket.statement?.status === "uploaded") {
          await processStatement(ticket.statement.id);
          return;
        }
        if (ticket.statement && ticket.statement.status !== "confirmed") setEditor(ticket.statement);
        setMessage(ticket.statement?.status === "confirmed" ? "هذا الكشف معتمد بالفعل. لم تُضف حركات مكررة." : "هذا الملف مرفوع بالفعل. راجع المسودة الموجودة أدناه.");
        return;
      }
      await uploadEvidence(ticket, new File([file], file.name, { type: mimeType }));
      await refresh();
      await processStatement(ticket.statementId!);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "تعذّر رفع الكشف."); setMessage(""); }
    finally { setBusy(""); }
  }
  async function showFile(id: string) {
    setBusy(id); setError("");
    try { const result = await paymentRequest<{ url: string }>(true, { action: "file_url", statementId: id }); setDocument({ id, url: result.url }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "تعذّر تحميل الملف."); }
    finally { setBusy(""); }
  }
  async function reconcile() {
    if (!accountId) return; setBusy("reconcile"); setError("");
    try { await paymentRequest(true, { action: "reconcile", accountId }); await refresh(); setMessage("اكتملت المطابقة. راجع حالات الطلبات وعلامات المتابعة."); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "تعذّرت المطابقة."); }
    finally { setBusy(""); }
  }
  return <div className="space-y-6"><form onSubmit={upload} className={`${panelClass} space-y-4`}><h2 className="flex items-center gap-2 font-display text-lg font-bold text-text-primary"><FileUp className="h-5 w-5 text-primary-400" />رفع كشف الحساب اليومي</h2><p className="text-sm leading-7 text-text-secondary">اختر الحساب صاحب الكشف، ثم ارفع الملف وراجع الحركات قبل اعتمادها. CSV أو XLSX أو PDF حتى 10 ميغابايت.</p><div className="grid gap-4 sm:grid-cols-2"><Field label="الحساب صاحب الكشف"><select required className={fieldClass} value={accountId} onChange={event => setAccountId(event.target.value)} disabled={!!busy}><option value="">اختر الحساب</option>{accounts.map(account => <option key={account.id} value={account.id}>{bankNames[account.bank]} · {account.display_name} · {account.account_number}</option>)}</select></Field><Field label="ملف كشف الحساب"><input type="file" accept=".csv,.xlsx,.pdf" disabled={!!busy} required onChange={event => setFile(event.target.files?.[0] || null)} className={`${fieldClass} file:me-3 file:rounded-lg file:border-0 file:bg-bg-hover file:px-2 file:py-1 file:text-text-primary`} /></Field></div><Notice>تظل المدفوعات بلا كشف كافٍ بانتظار الأدلة. تُراعي المطابقة مهلة قيد قدرها 48 ساعة، وتحتاج الاختلافات قراراً يدوياً.</Notice>{error && <Notice error>{error}</Notice>}{message && <Notice>{message}</Notice>}<div className="flex flex-wrap gap-2"><ActionButton type="submit" busy={busy === "upload"} disabled={!!busy || !accountId || !file}>رفع واستخراج الحركات</ActionButton><ActionButton secondary busy={busy === "reconcile"} disabled={!!busy || !accountId} onClick={() => void reconcile()}>إعادة مطابقة الحساب</ActionButton></div></form>
    {editor && <StatementEditor key={editor.id} statement={editor} onClose={() => setEditor(null)} onSaved={refresh} />}
    <section className={panelClass}><h2 className="mb-4 font-display text-lg font-bold text-text-primary">الكشوف المرفوعة</h2>{!statements.length ? <p className="py-5 text-center text-sm text-text-secondary">لا توجد كشوف مرفوعة حتى الآن.</p> : <div className="divide-y divide-border">{statements.map(statement => { const account = accounts.find(item => item.id === statement.account_id); return <article key={statement.id} className="space-y-3 py-4 first:pt-0"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-medium text-text-primary">{account ? bankNames[account.bank] : "حساب بنكي"} · {account?.display_name}</p><p className="mt-1 text-xs text-text-secondary">{dateTime(statement.created_at)} · {statement.rows?.length || 0} حركة</p></div><StatusBadge value={statement.status} /></div>{statement.coverage_start && <p className="text-xs leading-6 text-text-secondary">التغطية: {dateTime(statement.coverage_start)} — {dateTime(statement.coverage_end)} · {statement.complete ? "كاملة" : "جزئية"}</p>}{statement.error && <Notice error>{statement.error}</Notice>}<div className="flex flex-wrap gap-2"><ActionButton secondary disabled={!!busy} onClick={() => void showFile(statement.id)}>عرض الملف الأصلي</ActionButton>{statement.status !== "confirmed" && <><ActionButton secondary disabled={!!busy} onClick={() => setEditor(statement)}>مراجعة وتصحيح الصفوف</ActionButton><ActionButton secondary busy={busy === statement.id} disabled={!!busy} onClick={() => void processStatement(statement.id)}>إعادة استخراج الحركات</ActionButton></>}</div>{document?.id === statement.id && <a href={document.url} target="_blank" rel="noopener noreferrer" className="block text-sm text-primary-400 underline">فتح كشف الحساب برابط خاص مؤقت</a>}</article>; })}</div>}</section>
  </div>;
}
