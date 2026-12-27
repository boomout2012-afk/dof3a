"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy, CreditCard, ShieldCheck, Sparkles } from "lucide-react";
import type { PaymentOrder, PaymentReceipt, PaymentSummary } from "@/lib/payments/types";
import { bankNames, dateTime, money, paymentRequest, usePaymentData } from "@/components/payments/client";
import { ActionButton, Notice, panelClass, PaymentLoading, StatusBadge } from "@/components/payments/ui";
import { ReceiptUpload } from "@/components/payments/ReceiptUpload";
import { PaymentHistory } from "@/components/payments/PaymentHistory";
import { PlanPrice } from "@/components/payments/SubscriptionPromotion";

export default function BillingPage() {
  const { data, error, loading, refresh } = usePaymentData<PaymentSummary & { receipts?: PaymentReceipt[] }>();
  const [accountId, setAccountId] = useState("");
  const [checkout, setCheckout] = useState<PaymentOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!data?.orders.some(order => order.status === "processing")) return;
    const timer = window.setInterval(() => void refresh(), 10000);
    return () => window.clearInterval(timer);
  }, [data?.orders, refresh]);
  if (loading) return <PaymentLoading />;
  if (!data) return <div className="p-6"><Notice error>{error}</Notice><ActionButton onClick={() => void refresh()} className="mt-4">إعادة المحاولة</ActionButton></div>;
  const { plan, accounts, orders, subscription } = data;
  const enabledAccounts = accounts.filter(account => account.enabled);
  const selected = enabledAccounts.find(account => account.id === accountId) || enabledAccounts[0];
  const enabled = Boolean(plan?.enabled && plan.price_minor != null && plan.price_minor > 0 && enabledAccounts.length);

  async function createOrder() {
    if (!selected || busy) return;
    setBusy(true); setActionError("");
    try { const result = await paymentRequest<{ order: PaymentOrder }>(false, { action: "create_order", accountId: selected.id }); setCheckout(result.order); await refresh(); }
    catch (cause) { setActionError(cause instanceof Error ? cause.message : "تعذّر إنشاء طلب الدفع."); }
    finally { setBusy(false); }
  }
  async function copyAccount() {
    try { await navigator.clipboard.writeText(checkout!.snapshot.account_number); setCopied(true); }
    catch { setActionError("تعذّر النسخ التلقائي. يمكنك تحديد رقم الحساب ونسخه يدوياً."); }
  }

  return <div dir="rtl" className="mx-auto w-full max-w-5xl space-y-6 p-4 pb-10 sm:p-6">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="flex items-center gap-2 font-display text-2xl font-bold text-text-primary"><CreditCard className="h-6 w-6 text-primary-400" />الاشتراك والمدفوعات</h1><p className="mt-2 text-sm leading-7 text-text-secondary">حوّل من تطبيق البنك، وارفع إيصالك، وكمل مذاكرتك.</p><p className="mt-1 text-xs leading-6 text-text-muted">استرداد كامل خلال ٣ أيام من التفعيل. <Link href="/terms#refund" className="text-primary-400 underline underline-offset-4">قاعدة الاسترداد والشروط</Link></p></div>{data.isAdmin && <Link href="/admin/payments" className="rounded-xl border border-border px-4 py-3 text-sm text-primary-400 hover:bg-bg-hover">إدارة المدفوعات</Link>}</header>
    {(error || actionError) && <Notice error>{actionError || error}</Notice>}
    {subscription.tier === "premium" && <div className="flex items-start gap-3 rounded-2xl border border-success/30 bg-success/5 p-4"><ShieldCheck aria-hidden="true" className="mt-1 h-6 w-6 shrink-0 text-success" /><div><p className="font-medium text-text-primary">اشتراكك المميز مفعّل</p><p className="mt-1 text-sm leading-7 text-text-secondary">حتى {dateTime(subscription.expires_at)}. التجديد يضيف 30 يوماً بعد انتهاء اشتراكك الحالي.</p>{subscription.provisional && <p className="text-xs leading-6 text-text-secondary">بعض مدفوعاتك مقبولة مبدئياً وتنتظر المطابقة مع كشف البنك.</p>}</div></div>}
    <div className="grid gap-6 lg:grid-cols-5">
      <section className={`${panelClass} lg:col-span-2`} aria-labelledby="premium-heading"><div className="mb-5 inline-flex rounded-xl bg-primary-500/10 p-3 text-primary-400"><Sparkles aria-hidden="true" className="h-6 w-6" /></div><h2 id="premium-heading" className="font-display text-xl font-bold text-text-primary">دفعة مميز</h2><p className="mt-2 text-sm leading-7 text-text-secondary">مساحة أكبر للأسئلة، الاختبارات والملخصات كل يوم.</p><div className="my-6">{plan && <PlanPrice plan={plan} />}</div><ul className="space-y-3 text-sm text-text-primary">{plan && ([['chat', 'رسالة مع المساعد'], ['quiz', 'اختبار'], ['guide', 'ملخص']] as const).map(([key, label]) => <li key={key} className="flex items-center gap-2"><Check className="h-4 w-4 shrink-0 text-success" />{plan.limits[key]} {label} يومياً</li>)}<li className="flex items-start gap-2"><Check className="mt-1 h-4 w-4 shrink-0 text-success" />دفع مرة واحدة، بدون خصم تلقائي</li></ul><p className="mt-6 border-t border-border pt-4 text-xs leading-7 text-text-secondary">تظل الخطة المجانية متاحة. يتفعّل الاشتراك عند قبول الإيصال، وتُراجع المدفوعات لاحقاً مع كشف البنك.</p></section>
      <section className={`${panelClass} lg:col-span-3`} aria-labelledby="checkout-heading"><h2 id="checkout-heading" className="mb-4 font-display text-lg font-bold text-text-primary">{checkout ? "حوّل المبلغ وارفع الإيصال" : "اختر طريقة التحويل"}</h2>
        {!enabled && !checkout ? <Notice>الاشتراكات المدفوعة غير متاحة حالياً. يمكنك مواصلة الدراسة بالخطة المجانية.</Notice> : checkout ? <div className="space-y-5"><div className="space-y-3 rounded-xl bg-bg-raised p-4"><div className="flex items-center justify-between gap-2"><p className="text-sm text-text-secondary">{bankNames[checkout.snapshot.bank]}</p><StatusBadge value="awaiting_receipt" /></div><p className="font-medium text-text-primary">{checkout.snapshot.display_name || "حساب دفعة"}</p><div className="flex flex-wrap items-center justify-between gap-2"><bdi className="select-all break-all font-mono text-xl text-text-primary">{checkout.snapshot.account_number}</bdi><ActionButton secondary onClick={() => void copyAccount()}><Copy className="h-4 w-4" />{copied ? "تم النسخ" : "نسخ الحساب"}</ActionButton></div><p className="text-lg font-bold text-text-primary">المبلغ: {money(checkout.snapshot.price_minor)}</p><p className="text-xs leading-6 text-text-secondary">حوّل المبلغ كاملاً. رسوم البنك منفصلة. ينتهي الطلب في {dateTime(checkout.expires_at)} بتوقيت السودان.</p></div><Notice>تحقق من اسم المستفيد ورقم الحساب داخل تطبيق البنك قبل التحويل. لا تحوّل مرة ثانية إذا كان لديك دفع ينتظر المراجعة.</Notice><ReceiptUpload orderId={checkout.id} onComplete={async () => { await refresh(); setCheckout(null); }} /><button onClick={() => setCheckout(null)} className="text-sm text-text-secondary underline">متابعة الطلب لاحقاً من السجل</button></div> : <div className="space-y-4"><fieldset className="space-y-3"><legend className="sr-only">الحساب البنكي المستلم</legend>{enabledAccounts.map(account => <label key={account.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${selected?.id === account.id ? "border-primary-500 bg-primary-500/5" : "border-border hover:bg-bg-hover"}`}><input name="bank-account" type="radio" checked={selected?.id === account.id} onChange={() => setAccountId(account.id)} className="mt-1 accent-primary-600" /><span><span className="block text-sm font-medium text-text-primary">{bankNames[account.bank]}</span><span className="mt-1 block text-xs leading-6 text-text-secondary">{account.display_name}{!account.auto_accept_enabled && " · الإيصالات تخضع لمراجعة فريق المدفوعات"}</span></span></label>)}</fieldset><Notice>أنشئ طلباً أولاً ليظهر لك حساب التحويل الصحيح والمبلغ المطلوب.</Notice><ActionButton busy={busy} disabled={!enabled} onClick={() => void createOrder()} className="w-full">{subscription.tier === "premium" ? "تجديد الاشتراك" : "بدء الاشتراك"}</ActionButton></div>}
      </section>
    </div>
    <PaymentHistory orders={orders} receipts={data.receipts || []} subscription={subscription} refresh={refresh} />
  </div>;
}
