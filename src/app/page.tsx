"use client";

import { useState } from "react";
import Link from "next/link";
import { GraduationCap, Send, ArrowLeft, Check } from "lucide-react";
import ThemeToggle from "@/components/ThemeToggle";
import { StudentStudying, QuizIllustration, SummaryIllustration } from "@/components/illustrations";

const DEMO_TABS = ["اسأل سؤال", "امتحان تجريبي", "ملخص"] as const;

export default function LandingPage() {
  const [demoTab, setDemoTab] = useState<number>(0);

  return (
    <div className="min-h-screen bg-bg">
      {/* Nav */}
      <nav className="sticky top-0 z-50 bg-bg/80 backdrop-blur-lg border-b border-border">
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <GraduationCap className="h-7 w-7 text-primary-400" />
            <span className="text-xl font-display font-black text-text-primary">دفعة</span>
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link href="/auth/login" className="px-4 py-2 text-text-secondary hover:text-text-primary font-medium transition-colors text-sm hidden sm:block">تسجيل الدخول</Link>
            <Link href="/auth/signup" className="px-5 py-2.5 rounded-full bg-primary-500 hover:bg-primary-400 text-white font-bold text-sm transition-all hover:shadow-lg hover:shadow-primary-500/25 active:scale-[0.97]">ابدأ الآن</Link>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-primary-500/[0.04] via-transparent to-transparent" />
        <div className="max-w-3xl mx-auto px-5 pt-20 pb-10 md:pt-28 md:pb-14 text-center relative z-10">
          <h1 className="text-5xl md:text-7xl font-display font-black text-text-primary mb-8 opacity-0 animate-fade-up">
            <span className="block leading-tight">ذاكر بطريقة</span>
            <span className="block mt-3 md:mt-4 bg-gradient-to-l from-primary-400 to-accent-400 bg-clip-text text-transparent leading-tight">أذكى</span>
          </h1>
          <p className="text-xl md:text-2xl text-text-secondary max-w-xl mx-auto mb-10 leading-relaxed opacity-0 animate-fade-up stagger-1">
            دفعة مساعد ذكي يخليك تفهم المنهج السوداني، تحل امتحانات، وتتابع تقدمك. كل ده بالعربي.
          </p>
          <div className="flex justify-center mb-6 opacity-0 animate-fade-up stagger-2">
            <Link href="/auth/signup" className="px-10 py-4 rounded-full bg-primary-500 hover:bg-primary-400 text-white font-bold text-xl transition-all hover:shadow-xl hover:shadow-primary-500/25 active:scale-[0.97] inline-flex items-center gap-2">
              أنا طالب — ابدأ المذاكرة
              <ArrowLeft className="h-5 w-5" />
            </Link>
          </div>
          <p className="text-text-muted text-sm opacity-0 animate-fade-up stagger-3">سجّل في ثواني وابدأ المذاكرة</p>
          <div className="mt-12 opacity-0 animate-fade-up stagger-4">
            <StudentStudying className="w-80 md:w-[28rem] mx-auto" />
          </div>
        </div>

        {/* Interactive demo */}
        <div className="max-w-2xl mx-auto px-5 pb-20">
          <div className="relative group">
            <div className="absolute -inset-px rounded-2xl bg-gradient-to-b from-primary-500/20 to-accent-500/10 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
            <div className="relative rounded-2xl border border-border bg-bg-card overflow-hidden shadow-xl shadow-primary-500/5">
              <div className="flex border-b border-border">
                {DEMO_TABS.map((tab, i) => (
                  <button key={tab} onClick={() => setDemoTab(i)} className={`flex-1 py-2.5 text-sm font-bold transition-colors ${demoTab === i ? "text-primary-400 border-b-2 border-primary-500 bg-primary-500/5" : "text-text-muted hover:text-text-secondary"}`}>{tab}</button>
                ))}
              </div>
              {demoTab === 0 && <DemoChatContent />}
              {demoTab === 1 && <DemoQuizContent />}
              {demoTab === 2 && <DemoSummaryContent />}
            </div>
          </div>
        </div>
      </section>

      {/* Social proof */}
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
          <div className="w-px h-8 bg-border hidden md:block" />
          <div>
            <p className="text-4xl font-display font-black text-text-primary">سهل</p>
            <p className="text-text-muted text-sm mt-1">واجهة بسيطة</p>
          </div>
        </div>
      </section>

      {/* Feature: Ask */}
      <FeatureSection
        label="اسأل أي سؤال"
        heading="شرح فوري لأي موضوع في المنهج"
        description="اكتب سؤالك بالعربي وبيجيك شرح مبسط مع أمثلة محلولة خطوة بخطوة. زي مدرس خاص معاك ٢٤ ساعة."
        gradient="from-primary-500/[0.08] to-transparent"
        visual={
          <div className="relative">
            <div className="absolute -inset-3 bg-gradient-to-br from-primary-500/10 to-accent-500/5 rounded-2xl blur-xl" />
            <div className="relative rounded-2xl border border-border bg-bg-card p-5 text-right space-y-4 shadow-lg shadow-primary-500/5">
              <div className="flex items-center gap-3 pb-3 border-b border-border">
                <div className="w-8 h-8 rounded-lg bg-primary-500/10 flex items-center justify-center shrink-0">
                  <span className="text-sm">💬</span>
                </div>
                <p className="text-text-muted text-xs">مثال على سؤال</p>
              </div>
              <p className="text-text-primary font-bold text-sm leading-relaxed">&quot;وضح أنواع التفاعلات الكيميائية مع أمثلة&quot;</p>
              <div className="space-y-2 pt-1">
                <p className="text-text-secondary text-xs">الإجابة بتشمل:</p>
                {[
                  { label: "تفاعل اتحاد", desc: "A + B → AB", color: "bg-primary-500/10 text-primary-400 border-primary-500/20" },
                  { label: "تفاعل تحلل", desc: "AB → A + B", color: "bg-accent-500/10 text-accent-400 border-accent-500/20" },
                  { label: "تفاعل إحلال", desc: "A + BC → AC + B", color: "bg-primary-400/10 text-primary-300 border-primary-400/20" },
                ].map((t) => (
                  <div key={t.label} className={`flex items-center justify-between px-3 py-2 rounded-lg border ${t.color}`}>
                    <span className="font-mono text-[10px] opacity-70" dir="ltr">{t.desc}</span>
                    <span className="font-bold text-xs">{t.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        }
      />

      {/* Feature: Quiz */}
      <FeatureSection
        label="امتحانات تجريبية"
        heading="اعرف مستواك الحقيقي قبل الامتحان"
        description="أسئلة اختياري، مقالي، وحسابي — بنفس أسلوب الشهادة السودانية. تصحيح فوري وبتعرف نقاط ضعفك."
        gradient="from-accent-500/[0.08] to-transparent"
        reverse
        visual={<QuizIllustration className="w-full max-w-[400px] mx-auto" />}
      />

      {/* Feature: Guides */}
      <FeatureSection
        label="ملخصات ذكية"
        heading="ملخص شامل لأي فصل في دقائق"
        description="اختار المادة والموضوع وبيتولد ليك ملخص منظم ومرتب — وفّر ساعات من المذاكرة."
        gradient="from-primary-500/[0.06] to-transparent"
        visual={<SummaryIllustration className="w-full max-w-[400px] mx-auto" />}
      />

      {/* Subjects */}
      <section className="py-20 border-t border-border">
        <div className="max-w-3xl mx-auto px-5 text-center">
          <h2 className="text-3xl md:text-4xl font-display font-black text-text-primary mb-4 opacity-0 animate-fade-up">١٧ مادة — علمي وأدبي</h2>
          <p className="text-text-secondary text-lg mb-12 opacity-0 animate-fade-up stagger-1">كل المواد اللي بتحتاجها للشهادة السودانية</p>
          <div className="flex flex-wrap justify-center gap-2 opacity-0 animate-fade-up stagger-2">
            {["الرياضيات", "الفيزياء", "الكيمياء", "الأحياء", "العربية", "الإسلامية", "الجغرافيا", "التاريخ", "الإنجليزية", "الفرنسية", "الحاسوب"].map((s) => (
              <span key={s} className="px-5 py-2.5 rounded-full border border-border text-text-secondary text-base hover:border-primary-500/30 hover:text-primary-400 transition-all">{s}</span>
            ))}
          </div>
        </div>
      </section>

      {/* Steps */}
      <section className="py-20 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-primary-500/[0.05] via-transparent to-accent-500/[0.04]" />
        <div className="max-w-4xl mx-auto px-5 relative z-10">
          <h2 className="text-3xl md:text-4xl font-display font-black text-text-primary text-center mb-6 opacity-0 animate-fade-up">ابدأ في ثلاث خطوات</h2>
          <p className="text-text-secondary text-lg text-center mb-14 opacity-0 animate-fade-up stagger-1">من التسجيل للمذاكرة — أسهل مما تتخيل</p>
          <div className="grid md:grid-cols-3 gap-6">
            {[
              { num: "١", emoji: "🚀", title: "سجّل حسابك", desc: "سجّل حسابك في ثواني — بدون تعقيد", color: "from-primary-500 to-primary-600", glow: "shadow-primary-500/30" },
              { num: "٢", emoji: "📚", title: "اختار موادك", desc: "علمي أو أدبي — حدد المواد وخصص تجربتك", color: "from-accent-400 to-accent-500", glow: "shadow-accent-500/30" },
              { num: "٣", emoji: "✨", title: "ابدأ المذاكرة", desc: "اسأل، حل امتحانات، واحصل على ملخصات فورية", color: "from-primary-400 to-accent-400", glow: "shadow-primary-500/20" },
            ].map((step, i) => (
              <div key={step.num} className={`relative rounded-2xl border border-border bg-bg-card p-8 text-center card-hover-lift opacity-0 animate-fade-up stagger-${i + 1}`}>
                <div className={`w-12 h-12 rounded-xl bg-gradient-to-br ${step.color} text-white flex items-center justify-center font-display font-black text-lg mx-auto mb-5 shadow-md ${step.glow}`}>{step.num}</div>
                <span className="text-4xl block mb-4">{step.emoji}</span>
                <h3 className="font-display font-bold text-text-primary text-xl mb-3">{step.title}</h3>
                <p className="text-text-secondary leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
          <div className="hidden md:block absolute top-[55%] left-[22%] right-[22%] h-0.5 bg-gradient-to-l from-primary-500/20 via-accent-500/20 to-primary-500/20 rounded-full" />
        </div>
      </section>

      {/* Contact */}
      <ContactSection />

      {/* CTA */}
      <section className="py-28 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-primary-500/[0.07] to-accent-500/[0.05]" />
        <div className="absolute top-8 right-[15%] w-16 h-16 rounded-full bg-primary-400/10 animate-float" />
        <div className="absolute bottom-12 left-[10%] w-12 h-12 rounded-2xl bg-accent-400/10 animate-float" style={{ animationDelay: "1.5s" }} />
        <div className="max-w-2xl mx-auto px-5 text-center relative z-10">
          <span className="text-5xl block mb-6 opacity-0 animate-fade-up">🎓</span>
          <h2 className="text-3xl md:text-4xl lg:text-5xl font-display font-black text-text-primary leading-tight mb-6 opacity-0 animate-fade-up stagger-1">جاهز تبدأ؟</h2>
          <p className="text-text-secondary text-xl mb-10 max-w-md mx-auto opacity-0 animate-fade-up stagger-2">انضم لطلاب الشهادة السودانية وذاكر بذكاء مع دفعة</p>
          <Link href="/auth/signup" className="px-10 py-4 rounded-full bg-primary-500 hover:bg-primary-400 text-white font-bold text-lg transition-all hover:shadow-xl hover:shadow-primary-500/25 active:scale-[0.97] inline-flex items-center gap-2 opacity-0 animate-fade-up stagger-3">
            سجّل الآن
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border py-8">
        <div className="max-w-6xl mx-auto px-5 flex flex-col md:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <GraduationCap className="h-4 w-4 text-primary-400" />
            <span className="font-display font-bold text-text-primary text-sm">دفعة</span>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="text-text-muted text-xs hover:text-primary-400 transition-colors">سياسة الخصوصية</Link>
            <p className="text-text-muted text-xs">لطلاب الشهادة السودانية {new Date().getFullYear()}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

/* Feature Section */
function FeatureSection({ label, heading, description, gradient, visual, reverse }: {
  label: string; heading: string; description: string; gradient: string; visual: React.ReactNode; reverse?: boolean;
}) {
  return (
    <section className="relative overflow-hidden">
      <div className={`absolute inset-0 bg-gradient-to-b ${gradient}`} />
      <div className="max-w-5xl mx-auto px-5 py-20 md:py-28 relative z-10">
        <div className={`flex flex-col ${reverse ? "md:flex-row-reverse" : "md:flex-row"} items-center gap-12 md:gap-16`}>
          <div className="flex-1 text-right">
            <p className="text-primary-400 font-bold text-base mb-4 opacity-0 animate-fade-up">{label}</p>
            <h2 className="text-3xl md:text-4xl font-display font-black text-text-primary mb-6 leading-[1.35] opacity-0 animate-fade-up stagger-1">{heading}</h2>
            <p className="text-text-secondary text-lg leading-relaxed opacity-0 animate-fade-up stagger-2">{description}</p>
          </div>
          <div className="flex-1 w-full max-w-md opacity-0 animate-fade-up stagger-2">{visual}</div>
        </div>
      </div>
    </section>
  );
}

/* Demo: Chat */
function DemoChatContent() {
  return (
    <div className="p-5 space-y-3.5">
      {/* User message — aligned left in RTL */}
      <div className="flex justify-start">
        <div className="bg-gradient-to-r from-primary-500 to-primary-600 text-white px-4 py-2.5 rounded-2xl rounded-bl-sm text-sm max-w-[70%] text-right shadow-lg shadow-primary-500/20">
          اشرح لي قانون نيوتن الثاني
        </div>
      </div>
      {/* AI response — aligned right in RTL */}
      <div className="flex justify-end">
        <div className="bg-bg-raised/80 backdrop-blur-sm border border-border/60 px-4 py-3.5 rounded-2xl rounded-br-sm text-sm max-w-[85%] text-right space-y-3">
          <p className="text-text-primary font-semibold">قانون نيوتن الثاني بيقول إن:</p>
          <div className="rounded-xl bg-gradient-to-br from-primary-500/10 to-accent-500/10 border border-primary-500/20 p-4 text-center">
            <p className="text-2xl font-black bg-gradient-to-l from-primary-400 to-accent-400 bg-clip-text text-transparent tracking-wide" dir="ltr">F = m × a</p>
            <p className="text-text-muted text-[11px] mt-2">القوة (نيوتن) = الكتلة (كجم) × التسارع (م/ث²)</p>
          </div>
          <p className="text-text-secondary text-xs leading-relaxed">يعني كل ما الكتلة زادت، محتاج قوة أكبر عشان تحرك الجسم بنفس التسارع.</p>
        </div>
      </div>
    </div>
  );
}

/* Demo: Quiz */
function DemoQuizContent() {
  const [selected, setSelected] = useState<string | null>(null);
  const correct = "C";
  return (
    <div className="p-5 space-y-4 text-right">
      <div className="flex items-center justify-between">
        <span className="text-xs text-text-muted bg-bg-raised px-2.5 py-1 rounded-full">سؤال ١ من ٥</span>
        <span className="text-xs font-bold text-primary-400 bg-primary-500/10 px-2.5 py-1 rounded-full">⚡ فيزياء</span>
      </div>
      <p className="text-text-primary font-bold text-[15px] leading-relaxed">وحدة قياس القوة في النظام الدولي هي:</p>
      <div className="space-y-2.5">
        {[
          { key: "A", text: "الجول" },
          { key: "B", text: "الواط" },
          { key: "C", text: "النيوتن" },
          { key: "D", text: "الباسكال" },
        ].map((opt) => {
          const isSelected = selected === opt.key;
          const isCorrect = opt.key === correct;
          const showResult = selected !== null;
          let cls = "w-full flex items-center gap-3 px-4 py-3 rounded-xl border-2 text-sm transition-all ";
          if (showResult && isCorrect) cls += "border-green-500/60 bg-green-500/15 text-green-400";
          else if (showResult && isSelected && !isCorrect) cls += "border-red-400/50 bg-red-500/10 text-red-400";
          else if (!showResult) cls += "border-border hover:border-primary-500/40 hover:bg-primary-500/5 text-text-primary cursor-pointer";
          else cls += "border-transparent bg-bg-raised/50 text-text-muted";
          return (
            <button key={opt.key} onClick={() => !selected && setSelected(opt.key)} disabled={selected !== null} className={cls}>
              <span className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black shrink-0 ${
                showResult && isCorrect ? "bg-green-500/25 text-green-400" :
                showResult && isSelected && !isCorrect ? "bg-red-500/20 text-red-400" :
                "bg-bg-raised text-text-secondary"
              }`}>
                {showResult && isCorrect ? <Check className="h-3.5 w-3.5" /> : opt.key}
              </span>
              <span className="font-semibold">{opt.text}</span>
            </button>
          );
        })}
      </div>
      {selected && (
        <div className={`p-3.5 rounded-xl text-xs leading-relaxed font-medium ${
          selected === correct
            ? "bg-green-500/10 border border-green-500/30 text-green-400"
            : "bg-red-500/10 border border-red-400/30 text-red-400"
        }`}>
          {selected === correct
            ? "✅ إجابة صحيحة! النيوتن هو وحدة قياس القوة."
            : "❌ الإجابة الصحيحة هي النيوتن — وحدة القوة في النظام الدولي."}
        </div>
      )}
    </div>
  );
}

/* Demo: Summary */
function DemoSummaryContent() {
  const reactions = [
    { title: "تفاعل الاتحاد (التكوين)", formula: "A + B → AB", example: "تكوين الماء من الهيدروجين والأكسجين", color: "from-primary-500/15 to-primary-500/5", accent: "text-primary-400", border: "border-primary-500/20" },
    { title: "تفاعل التحلل (التفكك)", formula: "AB → A + B", example: "تحلل كربونات الكالسيوم بالحرارة", color: "from-accent-500/15 to-accent-500/5", accent: "text-accent-400", border: "border-accent-500/20" },
    { title: "تفاعل الإحلال البسيط", formula: "A + BC → AC + B", example: "تفاعل الزنك مع حمض الهيدروكلوريك", color: "from-primary-400/15 to-accent-400/5", accent: "text-primary-300", border: "border-primary-400/20" },
  ];

  return (
    <div className="p-5 text-right space-y-4">
      <div className="flex items-center justify-between">
        <span className="px-3 py-1 rounded-full bg-gradient-to-l from-accent-500/20 to-accent-500/10 text-accent-400 text-[11px] font-bold">✨ ملخص جاهز</span>
        <span className="text-[11px] font-bold text-primary-400 bg-primary-500/10 px-2.5 py-1 rounded-full">🧪 كيمياء</span>
      </div>
      <h3 className="text-text-primary font-display font-bold text-lg">أنواع التفاعلات الكيميائية</h3>
      <div className="space-y-2.5">
        {reactions.map((item, i) => (
          <div key={item.title} className={`rounded-xl border ${item.border} bg-gradient-to-l ${item.color} p-4 space-y-1.5`}>
            <div className="flex items-center justify-between">
              <span className={`font-mono text-xs ${item.accent} font-bold bg-bg/30 px-2 py-0.5 rounded`} dir="ltr">{item.formula}</span>
              <p className="text-text-primary font-bold text-sm">{item.title}</p>
            </div>
            <p className="text-text-secondary text-xs">{item.example}</p>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 pt-1 bg-primary-500/5 border border-primary-500/15 rounded-lg px-3 py-2">
        <span className="text-sm">📝</span>
        <p className="text-text-secondary text-[11px]">نقطة مهمة: التمييز بين أنواع التفاعلات يأتي كثيراً في الشهادة السودانية.</p>
      </div>
    </div>
  );
}

/* Contact */
function ContactSection() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSent(true);
    setName(""); setEmail(""); setMessage("");
    setTimeout(() => setSent(false), 4000);
  }

  return (
    <section className="py-16 border-t border-border" id="contact">
      <div className="max-w-lg mx-auto px-5">
        <h2 className="text-3xl md:text-4xl font-display font-black text-text-primary text-center mb-10 opacity-0 animate-fade-up">تواصل معنا</h2>
        <div className="opacity-0 animate-fade-up stagger-1">
          {sent && (
            <div className="mb-4 p-3 rounded-xl bg-success/10 border border-success/30 text-center animate-fade-up">
              <p className="text-success font-medium text-sm">تم إرسال رسالتك بنجاح! 🎉</p>
            </div>
          )}
          <form onSubmit={handleSubmit} className="rounded-2xl border border-border bg-bg-card p-5 md:p-6 space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5">الاسم</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="اسمك الكامل" required className="w-full px-4 py-3 rounded-lg border border-border bg-bg-raised text-text-primary text-sm outline-none transition-all focus:border-primary-500/40" />
            </div>
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5">البريد الإلكتروني</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@example.com" required dir="ltr" className="w-full px-4 py-3 rounded-lg border border-border bg-bg-raised text-text-primary text-sm outline-none transition-all focus:border-primary-500/40" />
            </div>
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5">الرسالة</label>
              <textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="اكتب رسالتك هنا..." required rows={4} className="w-full px-4 py-3 rounded-lg border border-border bg-bg-raised text-text-primary text-sm outline-none transition-all resize-y focus:border-primary-500/40" />
            </div>
            <button type="submit" className="w-full bg-primary-500 hover:bg-primary-400 text-white py-3 rounded-lg font-bold text-sm transition-all hover:shadow-lg hover:shadow-primary-500/25 active:scale-[0.98] flex items-center justify-center gap-2">
              إرسال الرسالة
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
