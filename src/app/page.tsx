"use client";

import { AccountDeletedNotice } from "@/components/AccountDeletedNotice";
import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  Check,
  ClipboardList,
  MessageCircle,
  Sparkles,
} from "lucide-react";
import Brand from "@/components/Brand";
import ThemeToggle from "@/components/ThemeToggle";
import StudyArtwork from "@/components/StudyArtwork";
import { PricingSection } from "@/components/payments/SubscriptionPromotion";

const DEMO_TABS = ["اسأل سؤال", "جرّب امتحان", "راجع ملخص"];
const tools = [
  {
    icon: MessageCircle,
    title: "السؤال عليك، والشرح علينا",
    description:
      "أي فكرة واقفة معاك؟ اسأل دفعة وافهمها بشرح مبسّط، خطوة بخطوة.",
    link: "ابدأ محادثة",
    tone: "mint",
  },
  {
    icon: ClipboardList,
    title: "جرّب، واتعلّم من إجابتك",
    description: "امتحانات على موادك، وتصحيح يساعدك تعرف فهمت شنو وتراجع شنو.",
    link: "اختبر مستواك",
    tone: "peach",
  },
  {
    icon: BookOpen,
    title: "المهم كله في مكان واحد",
    description: "حوّل الفصل الطويل لملخص مرتب. ارجع للمعلومة من غير ما تتوه.",
    link: "جهّز ملخصك",
    tone: "blue",
  },
];

export default function LandingPage() {
  const [demoTab, setDemoTab] = useState(0);
  return (
    <div>
      <nav className="site-nav" aria-label="التنقل الرئيسي">
        <div className="study-container site-nav-inner">
          <Brand />
          <div className="site-links">
            <a href="#tools">أدوات المذاكرة</a>
            <a href="#try">جرّب دفعة</a>
            <a href="#how">كيف تبدأ؟</a>
            <a href="#pricing">الخطط والأسعار</a>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              className="login-link text-sm text-text-secondary"
              href="/auth/login"
            >
              تسجيل الدخول
            </Link>
            <Link className="primary-button" href="/auth/signup">
              ابدأ رحلتك <ArrowLeft size={16} />
            </Link>
          </div>
        </div>
      </nav>
      <main id="main-content">
        <AccountDeletedNotice />
        <section className="study-container landing-hero">
          <div className="hero-copy">
            <span className="hero-label">
              <i />
              رفيقك للشهادة السودانية
            </span>
            <h1>
              مذاكرتك أخف.
              <br />
              <em>وفهمك أعمق.</em>
            </h1>
            <p>
              من أول «ما فهمت» لآخر «عرفت أحلّها». دفعة معاك في الشرح،
              الامتحانات والملخصات — بطريقتك وعلى راحتك.
            </p>
            <div className="hero-actions">
              <Link href="/auth/signup" className="primary-button">
                يلا نبدأ المذاكرة <ArrowLeft size={19} />
              </Link>
              <a href="#try" className="secondary-button">
                شوف دفعة بيعمل شنو
              </a>
            </div>
            <div className="hero-footnote">
              <span>
                <Check size={15} />
                بالعربي، خطوة بخطوة
              </span>
              <span>
                <Check size={15} />
                خطط تناسب رحلتك الدراسية
              </span>
            </div>
          </div>
          <StudyArtwork />
        </section>
        <div className="subject-ribbon">
          <div className="study-container">
            <strong>علمي أو أدبي، معاك.</strong>
            <span>الرياضيات</span>
            <span>الفيزياء</span>
            <span>الكيمياء</span>
            <span>العربية</span>
            <span>الإنجليزية</span>
            <span>وكل مواد مسارك ✦</span>
          </div>
        </div>
        <section
          id="tools"
          className="study-container landing-section scroll-mt-24"
        >
          <div className="section-intro">
            <div>
              <span className="eyebrow">مذاكرة تشبهك</span>
              <h2 className="section-title">
                كل اللي تحتاجه،
                <br />
                عشان تكمل بثقة.
              </h2>
            </div>
            <p>
              سؤال صغير أو فصل كامل. اختار الأداة المناسبة، وخلّي كل جلسة مذاكرة
              تقرّبك خطوة.
            </p>
          </div>
          <div className="tool-grid">
            {tools.map((tool, i) => (
              <Link
                key={tool.title}
                href="/auth/signup"
                className={"tool-card tone-" + tool.tone}
              >
                <span className="tool-number">0{i + 1}</span>
                <tool.icon />
                <h3>{tool.title}</h3>
                <p>{tool.description}</p>
                <span className="tool-link">
                  {tool.link}
                  <ArrowLeft size={16} />
                </span>
              </Link>
            ))}
          </div>
        </section>
        <section
          id="try"
          className="study-container landing-section demo-section scroll-mt-24"
        >
          <div>
            <span className="eyebrow">لمحة من دفعة</span>
            <h2 className="section-title">
              الفهم بيبدأ
              <br />
              بسؤال واحد.
            </h2>
            <p className="text-text-secondary leading-loose text-sm mb-6">
              شوف مثال على الشرح، جاوب سؤال تجريبي، أو راجع ملخص سريع. اختار من
              التبويبات وجرّب بنفسك.
            </p>
            <span className="inline-flex items-center gap-2 text-xs text-text-secondary">
              <Sparkles size={16} />
              أمثلة توضيحية من تجربة المذاكرة
            </span>
          </div>
          <div className="demo-window">
            <div
              className="demo-tabs"
              role="tablist"
              aria-label="أمثلة أدوات المذاكرة"
            >
              {DEMO_TABS.map((tab, i) => (
                <button
                  key={tab}
                  id={"demo-tab-" + i}
                  role="tab"
                  aria-selected={demoTab === i}
                  aria-controls="demo-panel"
                  tabIndex={demoTab === i ? 0 : -1}
                  onClick={() => setDemoTab(i)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                      e.preventDefault();
                      const next =
                        (i + (e.key === "ArrowLeft" ? 1 : -1) + 3) % 3;
                      setDemoTab(next);
                      document.getElementById("demo-tab-" + next)?.focus();
                    }
                  }}
                >
                  {tab}
                </button>
              ))}
            </div>
            <div
              id="demo-panel"
              role="tabpanel"
              aria-labelledby={"demo-tab-" + demoTab}
            >
              {demoTab === 0 ? (
                <DemoChatContent />
              ) : demoTab === 1 ? (
                <DemoQuizContent />
              ) : (
                <DemoSummaryContent />
              )}
            </div>
          </div>
        </section>
        <section
          id="how"
          className="study-container landing-section scroll-mt-24"
        >
          <span className="eyebrow">بداية بسيطة</span>
          <h2 className="section-title">افتح دفعة. وابدأ خطوتك.</h2>
          <div className="steps-list">
            {[
              [
                "١",
                "خلّينا نتعرف عليك",
                "سجّل حسابك عشان تحفظ محادثاتك، امتحاناتك وملخصاتك.",
              ],
              [
                "٢",
                "اختار مسارك وموادك",
                "علمي أو أدبي؟ خصّص مساحة المذاكرة على حسب احتياجك.",
              ],
              [
                "٣",
                "ذاكر بالطريقة المناسبة ليك",
                "اسأل، جرّب، راجع. وارجع لمذاكرتك في أي وقت.",
              ],
            ].map(([n, t, d]) => (
              <article key={n}>
                <b>{n}</b>
                <h3>{t}</h3>
                <p>{d}</p>
              </article>
            ))}
          </div>
        </section>
        <PricingSection />
        <section className="study-container landing-cta">
          <div>
            <span className="eyebrow">خطوة صغيرة اليوم، فرق كبير بكرة</span>
            <h2 className="section-title">جاهز نذاكر سوا؟</h2>
          </div>
          <Link href="/auth/signup" className="primary-button">
            افتح مساحة مذاكرتك <ArrowLeft size={18} />
          </Link>
        </section>
      </main>
      <footer className="study-container site-footer">
        <Brand />
        <p>صُممت لطلاب الشهادة السودانية، بكل اهتمام.</p>
        <Link href="/privacy">سياسة الخصوصية</Link>
        <Link href="/terms">الشروط والأحكام</Link>
        <span>© {new Date().getFullYear()} دفعة · Quad</span>
      </footer>
    </div>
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
          <p className="text-text-primary font-semibold">
            قانون نيوتن الثاني بيقول إن:
          </p>
          <div className="rounded-xl bg-gradient-to-br from-primary-500/10 to-accent-500/10 border border-primary-500/20 p-4 text-center">
            <p
              className="text-2xl font-black bg-gradient-to-l from-primary-400 to-accent-400 bg-clip-text text-transparent tracking-wide"
              dir="ltr"
            >
              F = m × a
            </p>
            <p className="text-text-muted text-[11px] mt-2">
              القوة (نيوتن) = الكتلة (كجم) × التسارع (م/ث²)
            </p>
          </div>
          <p className="text-text-secondary text-xs leading-relaxed">
            يعني كل ما الكتلة زادت، محتاج قوة أكبر عشان تحرك الجسم بنفس التسارع.
          </p>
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
        <span className="text-xs text-text-muted bg-bg-raised px-2.5 py-1 rounded-full">
          سؤال ١ من ٥
        </span>
        <span className="text-xs font-bold text-primary-400 bg-primary-500/10 px-2.5 py-1 rounded-full">
          ⚡ فيزياء
        </span>
      </div>
      <p className="text-text-primary font-bold text-[15px] leading-relaxed">
        وحدة قياس القوة في النظام الدولي هي:
      </p>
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
          let cls =
            "w-full flex items-center gap-3 px-4 py-3 rounded-xl border-2 text-sm transition-all ";
          if (showResult && isCorrect)
            cls += "border-green-500/60 bg-green-500/15 text-green-400";
          else if (showResult && isSelected && !isCorrect)
            cls += "border-red-400/50 bg-red-500/10 text-red-400";
          else if (!showResult)
            cls +=
              "border-border hover:border-primary-500/40 hover:bg-primary-500/5 text-text-primary cursor-pointer";
          else cls += "border-transparent bg-bg-raised/50 text-text-muted";
          return (
            <button
              key={opt.key}
              onClick={() => !selected && setSelected(opt.key)}
              disabled={selected !== null}
              className={cls}
            >
              <span
                className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black shrink-0 ${
                  showResult && isCorrect
                    ? "bg-green-500/25 text-green-400"
                    : showResult && isSelected && !isCorrect
                      ? "bg-red-500/20 text-red-400"
                      : "bg-bg-raised text-text-secondary"
                }`}
              >
                {showResult && isCorrect ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  opt.key
                )}
              </span>
              <span className="font-semibold">{opt.text}</span>
            </button>
          );
        })}
      </div>
      {selected && (
        <div
          className={`p-3.5 rounded-xl text-xs leading-relaxed font-medium ${
            selected === correct
              ? "bg-green-500/10 border border-green-500/30 text-green-400"
              : "bg-red-500/10 border border-red-400/30 text-red-400"
          }`}
        >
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
    {
      title: "تفاعل الاتحاد (التكوين)",
      formula: "A + B → AB",
      example: "تكوين الماء من الهيدروجين والأكسجين",
      color: "from-primary-500/15 to-primary-500/5",
      accent: "text-primary-400",
      border: "border-primary-500/20",
    },
    {
      title: "تفاعل التحلل (التفكك)",
      formula: "AB → A + B",
      example: "تحلل كربونات الكالسيوم بالحرارة",
      color: "from-accent-500/15 to-accent-500/5",
      accent: "text-accent-400",
      border: "border-accent-500/20",
    },
    {
      title: "تفاعل الإحلال البسيط",
      formula: "A + BC → AC + B",
      example: "تفاعل الزنك مع حمض الهيدروكلوريك",
      color: "from-primary-400/15 to-accent-400/5",
      accent: "text-primary-300",
      border: "border-primary-400/20",
    },
  ];

  return (
    <div className="p-5 text-right space-y-4">
      <div className="flex items-center justify-between">
        <span className="px-3 py-1 rounded-full bg-gradient-to-l from-accent-500/20 to-accent-500/10 text-accent-400 text-[11px] font-bold">
          ✨ ملخص جاهز
        </span>
        <span className="text-[11px] font-bold text-primary-400 bg-primary-500/10 px-2.5 py-1 rounded-full">
          🧪 كيمياء
        </span>
      </div>
      <h3 className="text-text-primary font-display font-bold text-lg">
        أنواع التفاعلات الكيميائية
      </h3>
      <div className="space-y-2.5">
        {reactions.map((item, i) => (
          <div
            key={item.title}
            className={`rounded-xl border ${item.border} bg-gradient-to-l ${item.color} p-4 space-y-1.5`}
          >
            <div className="flex items-center justify-between">
              <span
                className={`font-mono text-xs ${item.accent} font-bold bg-bg/30 px-2 py-0.5 rounded`}
                dir="ltr"
              >
                {item.formula}
              </span>
              <p className="text-text-primary font-bold text-sm">
                {item.title}
              </p>
            </div>
            <p className="text-text-secondary text-xs">{item.example}</p>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 pt-1 bg-primary-500/5 border border-primary-500/15 rounded-lg px-3 py-2">
        <span className="text-sm">📝</span>
        <p className="text-text-secondary text-[11px]">
          نقطة مهمة: التمييز بين أنواع التفاعلات يأتي كثيراً في الشهادة
          السودانية.
        </p>
      </div>
    </div>
  );
}
