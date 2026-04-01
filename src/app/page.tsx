"use client";

import { useState } from "react";
import Link from "next/link";
import { GraduationCap, Send, ArrowLeft, Check } from "lucide-react";
import ThemeToggle from "@/components/ThemeToggle";
import { StudentStudying, QuizIllustration, SummaryIllustration } from "@/components/illustrations";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-bg">
      {/* ── Nav ── */}
      <nav className="sticky top-0 z-50 bg-bg/80 backdrop-blur-lg border-b border-border">
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <GraduationCap className="h-7 w-7 text-primary-400" />
            <span className="text-xl font-display font-black text-text-primary">
              دفعة
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/auth/login"
              className="px-4 py-2 text-text-secondary hover:text-text-primary font-medium transition-colors text-sm hidden sm:block"
            >
              تسجيل الدخول
            </Link>
            <Link
              href="/auth/signup"
              className="px-5 py-2.5 rounded-full bg-primary-500 hover:bg-primary-400 text-white font-bold text-sm transition-all hover:shadow-lg hover:shadow-primary-500/25 active:scale-[0.97]"
            >
              ابدأ الآن
            </Link>
          </div>
        </div>
      </nav>

      {/* ── Hero ── */}
      <section className="relative overflow-hidden">
        {/* Background gradient */}
        <div className="absolute inset-0 bg-gradient-to-b from-primary-500/[0.04] via-transparent to-transparent" />

        <div className="max-w-3xl mx-auto px-5 pt-24 pb-12 md:pt-32 md:pb-16 text-center relative z-10">
          <h1 className="text-5xl md:text-7xl lg:text-8xl font-display font-black text-text-primary leading-[1.1] mb-8 opacity-0 animate-fade-up">
            ذاكر بطريقة
            <br />
            <span className="bg-gradient-to-l from-primary-400 to-accent-400 bg-clip-text text-transparent">
              أذكى
            </span>
          </h1>
          <p className="text-xl md:text-2xl text-text-secondary max-w-xl mx-auto mb-12 leading-relaxed opacity-0 animate-fade-up stagger-1">
            دفعة مساعد ذكي يخليك تفهم المنهج السوداني، تحل امتحانات، وتتابع
            تقدمك. كل ده بالعربي.
          </p>

          <div className="flex flex-col sm:flex-row gap-3 justify-center mb-8 opacity-0 animate-fade-up stagger-2">
            <Link
              href="/auth/signup"
              className="px-10 py-5 rounded-full bg-primary-500 hover:bg-primary-400 text-white font-bold text-xl transition-all hover:shadow-xl hover:shadow-primary-500/25 active:scale-[0.97] inline-flex items-center justify-center gap-2"
            >
              أنا طالب — ابدأ المذاكرة
              <ArrowLeft className="h-5 w-5" />
            </Link>
          </div>
          <p className="text-text-muted text-sm opacity-0 animate-fade-up stagger-3">
            سجّل في ثواني وابدأ المذاكرة
          </p>

          {/* Hero illustration */}
          <div className="mt-14 opacity-0 animate-fade-up stagger-4">
            <StudentStudying className="w-80 md:w-[28rem] mx-auto" />
          </div>
        </div>

        {/* Interactive product demo — the key visual */}
        <div className="max-w-2xl mx-auto px-5 pb-28 opacity-0 animate-fade-up stagger-3">
          <div className="relative group">
            <div className="absolute -inset-px rounded-2xl bg-gradient-to-b from-primary-500/20 to-accent-500/10 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
            <div className="relative rounded-2xl border border-border bg-bg-card overflow-hidden shadow-2xl shadow-primary-500/5">
              {/* Tab bar */}
              <div className="flex border-b border-border">
                {["اسأل سؤال", "امتحان تجريبي", "ملخص"].map((tab, i) => (
                  <button
                    key={tab}
                    className={`flex-1 py-3 text-sm font-bold transition-colors ${
                      i === 0
                        ? "text-primary-400 border-b-2 border-primary-500 bg-primary-500/5"
                        : "text-text-muted hover:text-text-secondary"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              {/* Chat content */}
              <div className="p-5 space-y-4" dir="ltr">
                <div className="flex justify-end">
                  <div className="bg-primary-500 text-white px-4 py-2.5 rounded-2xl rounded-br-md text-sm max-w-[75%] text-right">
                    اشرح لي قانون نيوتن الثاني
                  </div>
                </div>

                <div className="flex justify-start">
                  <div className="bg-bg-raised border border-border px-5 py-4 rounded-2xl rounded-bl-md text-sm max-w-[85%] text-right space-y-3">
                    <p className="text-text-primary font-medium">
                      قانون نيوتن الثاني بيقول إن:
                    </p>
                    <div className="rounded-xl bg-bg-card border border-border p-4 text-center">
                      <p className="text-2xl font-black bg-gradient-to-l from-primary-400 to-accent-400 bg-clip-text text-transparent">
                        F = m × a
                      </p>
                      <p className="text-text-muted text-xs mt-2">
                        القوة (نيوتن) = الكتلة (كجم) × التسارع (م/ث²)
                      </p>
                    </div>
                    <p className="text-text-secondary text-xs leading-relaxed">
                      يعني كل ما الكتلة زادت، محتاج قوة أكبر عشان تحرك الجسم
                      بنفس التسارع.
                    </p>
                  </div>
                </div>

                <div className="flex justify-start">
                  <div className="bg-bg-raised border border-border px-4 py-3 rounded-2xl rounded-bl-md">
                    <div className="loading-dots">
                      <span></span>
                      <span></span>
                      <span></span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Social proof strip ── */}
      <section className="border-y border-border py-12">
        <div className="max-w-4xl mx-auto px-5 flex flex-wrap items-center justify-center gap-12 md:gap-20 text-center">
          <div>
            <p className="text-4xl font-display font-black text-text-primary">١٧</p>
            <p className="text-text-muted text-sm mt-1">مادة دراسية</p>
          </div>
          <div className="w-px h-8 bg-border hidden md:block" />
          <div>
            <p className="text-4xl font-display font-black text-text-primary">24/7</p>
            <p className="text-text-muted text-sm mt-1">متاح دائماً</p>
          </div>
          <div className="w-px h-10 bg-border hidden md:block" />
          <div>
            <p className="text-4xl font-display font-black text-text-primary">سهل</p>
            <p className="text-text-muted text-sm mt-1">واجهة بسيطة</p>
          </div>
        </div>
      </section>

      {/* ── Concept 1: Ask ── */}
      <FeatureSection
        label="اسأل أي سؤال"
        heading="شرح فوري لأي موضوع في المنهج"
        description="اكتب سؤالك بالعربي وبيجيك شرح مبسط مع أمثلة محلولة خطوة بخطوة. زي مدرس خاص معاك ٢٤ ساعة."
        gradient="from-primary-500/[0.08] to-transparent"
        visual={
          <div className="relative">
            <div className="absolute -inset-3 bg-gradient-to-br from-primary-500/10 to-accent-500/5 rounded-3xl blur-xl" />
            <div className="relative rounded-3xl border border-border bg-bg-card p-8 text-right space-y-5 shadow-lg shadow-primary-500/5">
              {/* Header */}
              <div className="flex items-center gap-3 pb-4 border-b border-border">
                <div className="w-10 h-10 rounded-xl bg-primary-500/10 flex items-center justify-center shrink-0">
                  <span className="text-lg">💬</span>
                </div>
                <div>
                  <p className="text-text-muted text-sm">مثال على سؤال</p>
                </div>
              </div>

              {/* Question */}
              <p className="text-text-primary font-bold text-lg leading-relaxed">
                &quot;وضح أنواع التفاعلات الكيميائية مع أمثلة&quot;
              </p>

              {/* AI response preview */}
              <div className="space-y-3 pt-2">
                <p className="text-text-secondary text-sm">الإجابة بتشمل:</p>
                {[
                  { label: "تفاعل اتحاد", desc: "A + B → AB", color: "bg-primary-500/10 text-primary-400 border-primary-500/20" },
                  { label: "تفاعل تحلل", desc: "AB → A + B", color: "bg-accent-500/10 text-accent-400 border-accent-500/20" },
                  { label: "تفاعل إحلال", desc: "A + BC → AC + B", color: "bg-primary-400/10 text-primary-300 border-primary-400/20" },
                  { label: "تفاعل تعادل", desc: "حمض + قاعدة → ملح + ماء", color: "bg-accent-400/10 text-accent-500 border-accent-400/20" },
                ].map((t) => (
                  <div key={t.label} className={`flex items-center justify-between px-4 py-3 rounded-xl border ${t.color}`}>
                    <span className="font-mono text-xs opacity-70" dir="ltr">{t.desc}</span>
                    <span className="font-bold text-sm">{t.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        }
      />

      {/* ── Concept 2: Quiz ── */}
      <FeatureSection
        label="امتحانات تجريبية"
        heading="اعرف مستواك الحقيقي قبل الامتحان"
        description="أسئلة اختياري، مقالي، وحسابي — بنفس أسلوب الشهادة السودانية. تصحيح فوري وبتعرف نقاط ضعفك."
        gradient="from-accent-500/[0.08] to-transparent"
        reverse
        visual={<QuizIllustration className="w-full max-w-[400px] mx-auto" />}
      />

      {/* ── Concept 3: Guides ── */}
      <FeatureSection
        label="ملخصات ذكية"
        heading="ملخص شامل لأي فصل في دقائق"
        description="اختار المادة والموضوع وبيتولد ليك ملخص منظم ومرتب — وفّر ساعات من المذاكرة."
        gradient="from-primary-500/[0.06] to-transparent"
        visual={<SummaryIllustration className="w-full max-w-[400px] mx-auto" />}
      />

      {/* ── Subjects ── */}
      <section className="py-28 border-t border-border">
        <div className="max-w-3xl mx-auto px-5 text-center">
          <h2 className="text-3xl md:text-4xl font-display font-black text-text-primary mb-4 opacity-0 animate-fade-up">
            ١٧ مادة — علمي وأدبي
          </h2>
          <p className="text-text-secondary text-lg mb-12 opacity-0 animate-fade-up stagger-1">
            كل المواد اللي بتحتاجها للشهادة السودانية
          </p>
          <div className="flex flex-wrap justify-center gap-2 opacity-0 animate-fade-up stagger-2">
            {[
              "الرياضيات", "الفيزياء", "الكيمياء", "الأحياء", "العربية",
              "الإسلامية", "الجغرافيا", "التاريخ", "الإنجليزية", "التجارية", "السياسية",
            ].map((s) => (
              <span
                key={s}
                className="px-5 py-2.5 rounded-full border border-border text-text-secondary text-base hover:border-primary-500/30 hover:text-primary-400 transition-all"
              >
                {s}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* ── How it works ── */}
      <section className="py-28 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-primary-500/[0.05] via-transparent to-accent-500/[0.04]" />
        <div className="max-w-4xl mx-auto px-5 relative z-10">
          <h2 className="text-3xl md:text-4xl font-display font-black text-text-primary text-center mb-6 opacity-0 animate-fade-up">
            ابدأ في ثلاث خطوات
          </h2>
          <p className="text-text-secondary text-lg text-center mb-16 opacity-0 animate-fade-up stagger-1">
            من التسجيل للمذاكرة — أسهل مما تتخيل
          </p>

          <div className="grid md:grid-cols-3 gap-6">
            {[
              {
                num: "١",
                emoji: "🚀",
                title: "سجّل حسابك",
                desc: "سجّل حسابك في ثواني — بدون تعقيد",
                color: "from-primary-500 to-primary-600",
                glow: "shadow-primary-500/30",
              },
              {
                num: "٢",
                emoji: "📚",
                title: "اختار موادك",
                desc: "علمي أو أدبي — حدد المواد وخصص تجربتك",
                color: "from-accent-400 to-accent-500",
                glow: "shadow-accent-500/30",
              },
              {
                num: "٣",
                emoji: "✨",
                title: "ابدأ المذاكرة",
                desc: "اسأل، حل امتحانات، واحصل على ملخصات فورية",
                color: "from-primary-400 to-accent-400",
                glow: "shadow-primary-500/20",
              },
            ].map((step, i) => (
              <div
                key={step.num}
                className={`relative rounded-3xl border border-border bg-bg-card p-8 text-center card-hover-lift opacity-0 animate-fade-up stagger-${i + 1}`}
              >
                {/* Number badge */}
                <div className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${step.color} text-white flex items-center justify-center font-display font-black text-lg mx-auto mb-5 shadow-lg ${step.glow}`}>
                  {step.num}
                </div>
                <span className="text-4xl block mb-4">{step.emoji}</span>
                <h3 className="font-display font-bold text-text-primary text-xl mb-3">
                  {step.title}
                </h3>
                <p className="text-text-secondary leading-relaxed">
                  {step.desc}
                </p>
              </div>
            ))}
          </div>

          {/* Connector line (desktop) */}
          <div className="hidden md:block absolute top-[52%] left-[20%] right-[20%] h-0.5 bg-gradient-to-l from-primary-500/20 via-accent-500/20 to-primary-500/20 rounded-full" />
        </div>
      </section>

      {/* ── Contact ── */}
      <ContactSection />

      {/* ── CTA (now below contact) ── */}
      <section className="py-32 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-primary-500/[0.07] to-accent-500/[0.05]" />
        <div className="absolute top-12 right-[15%] w-20 h-20 rounded-full bg-primary-400/10 animate-float" />
        <div className="absolute bottom-16 left-[10%] w-14 h-14 rounded-2xl bg-accent-400/10 animate-float" style={{ animationDelay: "1.5s" }} />
        <div className="max-w-2xl mx-auto px-5 text-center relative z-10">
          <span className="text-5xl block mb-6 opacity-0 animate-fade-up">🎓</span>
          <h2 className="text-4xl md:text-5xl lg:text-6xl font-display font-black text-text-primary mb-6 opacity-0 animate-fade-up stagger-1">
            جاهز تبدأ؟
          </h2>
          <p className="text-text-secondary text-xl mb-10 max-w-md mx-auto opacity-0 animate-fade-up stagger-2">
            انضم لطلاب الشهادة السودانية وذاكر بذكاء مع دفعة
          </p>
          <Link
            href="/auth/signup"
            className="px-12 py-5 rounded-full bg-primary-500 hover:bg-primary-400 text-white font-bold text-xl transition-all hover:shadow-xl hover:shadow-primary-500/25 active:scale-[0.97] inline-flex items-center gap-2 opacity-0 animate-fade-up stagger-3"
          >
            سجّل الآن
            <ArrowLeft className="h-5 w-5" />
          </Link>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer className="border-t border-border py-10">
        <div className="max-w-6xl mx-auto px-5 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <GraduationCap className="h-5 w-5 text-primary-400" />
            <span className="font-display font-bold text-text-primary text-sm">دفعة</span>
          </div>
          <p className="text-text-muted text-xs">
            لطلاب الشهادة السودانية {new Date().getFullYear()}
          </p>
        </div>
      </footer>
    </div>
  );
}

/* ── Feature Section (Brilliant-style alternating) ── */
function FeatureSection({
  label,
  heading,
  description,
  gradient,
  visual,
  reverse,
}: {
  label: string;
  heading: string;
  description: string;
  gradient: string;
  visual: React.ReactNode;
  reverse?: boolean;
}) {
  return (
    <section className="relative overflow-hidden">
      <div className={`absolute inset-0 bg-gradient-to-b ${gradient}`} />
      <div className="max-w-5xl mx-auto px-5 py-28 md:py-36 relative z-10">
        <div className={`flex flex-col ${reverse ? "md:flex-row-reverse" : "md:flex-row"} items-center gap-16 md:gap-20`}>
          {/* Text */}
          <div className="flex-1 text-right">
            <p className="text-primary-400 font-bold text-base mb-4 opacity-0 animate-fade-up">
              {label}
            </p>
            <h2 className="text-3xl md:text-4xl lg:text-5xl font-display font-black text-text-primary mb-6 leading-tight opacity-0 animate-fade-up stagger-1">
              {heading}
            </h2>
            <p className="text-text-secondary text-lg leading-relaxed opacity-0 animate-fade-up stagger-2">
              {description}
            </p>
          </div>
          {/* Visual */}
          <div className="flex-1 w-full max-w-md opacity-0 animate-fade-up stagger-2">
            {visual}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── Contact ── */
function ContactSection() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSent(true);
    setName("");
    setEmail("");
    setMessage("");
    setTimeout(() => setSent(false), 4000);
  }

  return (
    <section className="py-28 border-t border-border" id="contact">
      <div className="max-w-lg mx-auto px-5">
        <h2 className="text-3xl md:text-4xl font-display font-black text-text-primary text-center mb-10 opacity-0 animate-fade-up">
          تواصل معنا
        </h2>

        <div className="opacity-0 animate-fade-up stagger-1">
            {sent && (
              <div className="mb-5 p-4 rounded-2xl bg-success/10 border border-success/30 text-center animate-fade-up">
                <p className="text-success font-medium">تم إرسال رسالتك بنجاح! 🎉</p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="rounded-3xl border border-border bg-bg-card p-6 md:p-8 space-y-4">
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">الاسم</label>
                <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="اسمك الكامل" required className="w-full px-5 py-3.5 rounded-xl border border-border bg-bg-raised text-text-primary outline-none transition-all focus:border-primary-500/40" />
              </div>
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">البريد الإلكتروني</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@example.com" required dir="ltr" className="w-full px-5 py-3.5 rounded-xl border border-border bg-bg-raised text-text-primary outline-none transition-all focus:border-primary-500/40" />
              </div>
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">الرسالة</label>
                <textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="اكتب رسالتك هنا..." required rows={5} className="w-full px-5 py-3.5 rounded-xl border border-border bg-bg-raised text-text-primary outline-none transition-all resize-y focus:border-primary-500/40" />
              </div>
              <button type="submit" className="w-full bg-primary-500 hover:bg-primary-400 text-white py-4 rounded-xl font-bold text-lg transition-all hover:shadow-lg hover:shadow-primary-500/25 active:scale-[0.98] flex items-center justify-center gap-2">
                إرسال الرسالة
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
      </div>
    </section>
  );
}
