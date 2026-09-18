"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, Check, Sparkles, ShieldCheck } from "lucide-react";
import type { SubscriptionOffer } from "@/lib/payments/offer";
import type { PaymentPlan } from "@/lib/payments/types";
import { resolvePlanPrice } from "@/lib/payments/pricing";

type OfferState = { data: (SubscriptionOffer & { subscription?: { tier: string; expiresAt: string | null } }) | null; error: boolean };
const SubscriptionContext = createContext<OfferState>({ data: null, error: false });
const number = (value: number) => new Intl.NumberFormat("ar-SD", { maximumFractionDigits: 2 }).format(value);
const date = (value: string) => new Intl.DateTimeFormat("ar-SD", { day: "numeric", month: "long", timeZone: "Africa/Khartoum" }).format(new Date(value));
const features = [["chat", "رسالة"], ["quiz", "امتحان"], ["guide", "ملخص"]] as const;

function useOffer(url: string, refreshVersion = 0) {
  const [state, setState] = useState<OfferState>({ data: null, error: false });
  useEffect(() => {
    let disposed = false;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    fetch(url, { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Offer unavailable");
        return response.json();
      }).then(data => setState({ data, error: false }))
      .catch(() => { if (!disposed) setState({ data: null, error: true }); })
      .finally(() => clearTimeout(timeout));
    return () => { disposed = true; clearTimeout(timeout); controller.abort(); };
  }, [url, refreshVersion]);
  return state;
}

export function SubscriptionProvider({ children }: { children: ReactNode }) {
  // One small request for both promotions, retained across student tab changes.
  const pathname = usePathname();
  const previous = useRef(pathname);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (previous.current === "/billing" && pathname !== "/billing") setVersion(value => value + 1);
    previous.current = pathname;
  }, [pathname]);
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") setVersion(value => value + 1); };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, []);
  const state = useOffer("/api/subscription", version);
  return <SubscriptionContext.Provider value={state}>{children}</SubscriptionContext.Provider>;
}

export function PlanPrice({ plan, compact = false }: { plan: PaymentPlan; compact?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!plan.offer_ends_at) return;
    const timer = setInterval(() => setNow(Date.now()), 60000);
    const remaining = Date.parse(plan.offer_ends_at) - Date.now();
    const deadline = remaining > 0 && remaining < 2147483647 ? setTimeout(() => setNow(Date.now()), remaining + 5) : undefined;
    return () => { clearInterval(timer); clearTimeout(deadline); };
  }, [plan.offer_ends_at]);
  const price = resolvePlanPrice(plan, now);
  return <div className={`subscription-price ${compact ? "subscription-price-compact" : ""}`}>
    {price.active && <div className="subscription-deal"><del>{number(price.regular! / 100)} ج.س</del><span>وفّر {number(price.saving / 100)} ج.س</span></div>}
    <p><strong>{price.price == null ? "يُعلن قريباً" : number(price.price / 100)}</strong>{price.price != null && <span> ج.س <small>/ {plan.duration_days} يوماً</small></span>}</p>
    {price.active && <p className="subscription-deadline">عرض حتى {date(plan.offer_ends_at!)} · بتوقيت السودان</p>}
  </div>;
}

export function UpgradeCard({ compact = false }: { compact?: boolean }) {
  const { data, error } = useContext(SubscriptionContext);
  const subscribed = data?.subscription?.tier === "premium" && Date.parse(data.subscription.expiresAt || "") > Date.now();
  if (!data) return <aside className={`subscription-promo ${compact ? "subscription-promo-compact" : ""}`} aria-label="دفعة مميز">
    <span className="eyebrow">دفعة مميز</span>
    <p className="mt-2 text-sm text-text-secondary">{error ? "مساحة أكبر لمذاكرتك. اكتشف تفاصيل الاشتراك." : "نجهّز ليك تفاصيل دفعة مميز…"}</p>
    {error && <Link href="/billing" className="subscription-link">تفاصيل الاشتراك <ArrowLeft size={16} /></Link>}
  </aside>;
  if (subscribed) return <aside className={`subscription-promo subscription-member ${compact ? "subscription-promo-compact" : ""}`}>
    <span className="eyebrow"><ShieldCheck size={16} /> دفعة مميز معاك</span>
    <h2>مساحة أكبر لطموحك.</h2>
    <p>اشتراكك مفعّل حتى {date(data.subscription!.expiresAt!)}. يلا نكمّل مذاكرة!</p>
    <Link href="/billing" className="subscription-link">{Date.parse(data.subscription!.expiresAt!) - Date.now() <= 7 * 86400000 ? "جدّد اشتراكك" : "تفاصيل اشتراكك"}<ArrowLeft size={16} /></Link>
  </aside>;
  return <aside className={`subscription-promo ${compact ? "subscription-promo-compact" : ""}`} aria-label="الاشتراك في دفعة مميز">
    <div className="subscription-copy">
      <span className="eyebrow"><Sparkles size={16} /> دفعة مميز</span>
      <h2>{compact ? "خلي طموحك ياخد راحته." : "أسئلتك كتيرة؟ خلّي ليها مساحة."}</h2>
      <p>{compact ? "أسئلة، امتحانات وملخصات أكتر كل يوم." : "من الفكرة الصعبة لآخر مراجعة، زوّد فرصتك للفهم والتدريب كل يوم."}</p>
      {!compact && data.plan && <ul className="subscription-allowances">{features.map(([key, label]) => <li key={key}><Check size={15} /><strong>{number(data.plan!.limits[key])}</strong> {label} يومياً</li>)}</ul>}
    </div>
    <div className="subscription-action">
      {data.plan && <PlanPrice plan={data.plan} compact={compact} />}
      <Link href="/billing" className="primary-button">{data.checkoutAvailable ? "اشترك في دفعة مميز" : "اكتشف دفعة مميز"}<ArrowLeft size={17} /></Link>
      <p className="subscription-footnote">{data.checkoutAvailable ? "دفعة واحدة · بدون تجديد تلقائي" : "الدفع غير متاح حالياً · جرّب الخطة المجانية"}</p>
    </div>
  </aside>;
}

export function PricingSection() {
  const { data, error } = useOffer("/api/plans");
  return <section id="pricing" className="study-container pricing-section" aria-labelledby="pricing-title">
    <div className="pricing-intro"><span className="eyebrow">على قدّ احتياجك</span><h2 id="pricing-title">ابدأ بخطوة.<br /><em>وكبّر مساحة مذاكرتك.</em></h2><p>جرّب دفعة مجاناً، واختار مميز لما تحتاج أسئلة وتدريب أكتر.</p></div>
    {!data ? <p role="status" className="py-8 text-text-secondary">{error ? "تعذّر تحميل الأسعار. تقدر تبدأ مجاناً ونوريك الخطط داخل حسابك." : "جارٍ تحميل الخطط والأسعار…"}<Link href="/auth/signup" className="subscription-link mt-4">ابدأ مجاناً <ArrowLeft size={16} /></Link></p> : <div className="pricing-options">
      <article className="pricing-free"><span className="eyebrow">أول خطوة</span><h3>دفعة مجاني</h3><p className="pricing-free-price">مجاني <small>من غير التزام</small></p><ul>{features.map(([key, label]) => <li key={key}><Check size={17} />{number(data.freeLimits[key])} {label} يومياً</li>)}</ul><Link href="/auth/signup" className="subscription-link">ابدأ مجاناً <ArrowLeft size={17} /></Link></article>
      <article className="pricing-premium"><span className="eyebrow"><Sparkles size={16} /> مساحة لطموح أكبر</span><h3>دفعة مميز</h3><p className="text-sm leading-7 text-text-secondary">اسأل براحتك، اتدرّب أكتر، واجمع المهم في ملخصاتك.</p>{data.plan && <><PlanPrice plan={data.plan} /><ul>{features.map(([key, label]) => <li key={key}><Check size={17} /><strong>{number(data.plan!.limits[key])}</strong> {label} يومياً</li>)}</ul></>}<Link href="/billing" className="primary-button">{data.checkoutAvailable ? "اختار دفعة مميز" : "اكتشف دفعة مميز"}<ArrowLeft size={17} /></Link><p className="subscription-footnote">{data.checkoutAvailable ? "دفعة واحدة لكل 30 يوماً · بدون تجديد تلقائي" : "الاشتراك المدفوع غير متاح حالياً. البداية المجانية متاحة."}</p></article>
    </div>}
  </section>;
}
