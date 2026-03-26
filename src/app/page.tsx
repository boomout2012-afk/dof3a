"use client";

import Link from "next/link";
import { BookOpen, Brain, FileText, GraduationCap } from "lucide-react";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-bg geo-pattern">
      {/* Header */}
      <header className="container mx-auto px-4 py-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sand-500/10 flex items-center justify-center">
            <GraduationCap className="h-6 w-6 text-sand-400" />
          </div>
          <span className="text-2xl font-display font-bold text-text-primary">دفعة</span>
        </div>
        <div className="flex gap-3">
          <Link href="/auth/login" className="px-5 py-2.5 text-text-secondary hover:text-sand-400 font-medium transition-colors">
            تسجيل الدخول
          </Link>
          <Link href="/auth/signup" className="px-6 py-2.5 bg-sand-500 text-bg rounded-xl hover:bg-sand-400 font-bold transition-all hover:shadow-lg hover:shadow-sand-500/20">
            إنشاء حساب
          </Link>
        </div>
      </header>

      {/* Hero */}
      <main className="container mx-auto px-4 pt-20 pb-28 text-center">
        <h1 className="text-4xl md:text-6xl font-display font-black text-text-primary mb-6 leading-tight opacity-0 animate-fade-up">
          مساعدك الذكي لامتحان
          <br />
          <span className="text-sand-400">الشهادة السودانية</span>
        </h1>
        <p className="text-lg md:text-xl text-text-secondary mb-12 max-w-2xl mx-auto leading-relaxed opacity-0 animate-fade-up stagger-1">
          ذاكر بذكاء مع دفعة — مساعد دراسة مدعوم بالذكاء الاصطناعي مبني على المنهج السوداني. اسأل أي سؤال، حل امتحانات، واحصل على ملخصات فورية.
        </p>

        <Link href="/auth/signup" className="inline-block px-10 py-4 bg-gradient-to-l from-sand-500 to-sand-600 text-bg text-lg rounded-2xl font-bold transition-all hover:scale-[1.03] shadow-lg shadow-sand-500/20 opacity-0 animate-fade-up stagger-2">
          ابدأ المذاكرة مجاناً
        </Link>

        {/* Features */}
        <div className="grid md:grid-cols-3 gap-6 mt-28 text-right">
          <FeatureCard icon={<Brain className="h-8 w-8 text-sand-400" />} title="اسأل أي سؤال" description="اسأل عن أي موضوع في المنهج واحصل على شرح مبسط ومفصل مع أمثلة محلولة" delay="stagger-3" />
          <FeatureCard icon={<FileText className="h-8 w-8 text-teal-400" />} title="امتحانات تجريبية" description="حل أسئلة بنفس أسلوب امتحان الشهادة السودانية مع تصحيح فوري وشرح" delay="stagger-4" />
          <FeatureCard icon={<BookOpen className="h-8 w-8 text-sand-300" />} title="ملخصات ذكية" description="احصل على ملخصات شاملة لكل فصل منظمة ومرتبة وجاهزة للمراجعة" delay="stagger-5" />
        </div>
      </main>

      <footer className="border-t border-border py-8 text-center text-text-muted text-sm">
        <p>دفعة — لطلاب الشهادة السودانية {new Date().getFullYear()}</p>
      </footer>
    </div>
  );
}

function FeatureCard({ icon, title, description, delay }: { icon: React.ReactNode; title: string; description: string; delay: string }) {
  return (
    <div className={`glass rounded-2xl p-8 hover:bg-bg-hover transition-all group opacity-0 animate-fade-up ${delay}`}>
      <div className="mb-5 inline-flex p-3 rounded-xl bg-bg-raised group-hover:scale-110 transition-transform">{icon}</div>
      <h3 className="text-xl font-display font-bold text-text-primary mb-3">{title}</h3>
      <p className="text-text-secondary leading-relaxed">{description}</p>
    </div>
  );
}
