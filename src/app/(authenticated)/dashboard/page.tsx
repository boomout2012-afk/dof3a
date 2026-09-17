"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  MessageCircle,
  ClipboardList,
  BookOpen,
  FileText,
  ArrowLeft,
  Lightbulb,
  Sparkles,
} from "lucide-react";
import Confetti from "@/components/Confetti";
import UsageCredits from "@/components/dashboard/UsageCredits";

const quickActions = [
  {
    href: "/chat",
    icon: MessageCircle,
    title: "اسأل سؤال",
    description: "اسأل عن أي موضوع في المنهج",
    color: "text-primary-400 bg-primary-500/10",
  },
  {
    href: "/quiz",
    icon: ClipboardList,
    title: "امتحان تجريبي",
    description: "اختبر نفسك بأسئلة الشهادة",
    color: "text-accent-400 bg-accent-500/10",
  },
  {
    href: "/guides",
    icon: BookOpen,
    title: "ملخص دراسي",
    description: "احصل على ملخص لأي فصل",
    color: "text-primary-300 bg-primary-300/10",
  },
  {
    href: "/exams",
    icon: FileText,
    title: "أوراق سابقة",
    description: "حل امتحانات السنوات السابقة",
    color: "text-orange-400 bg-orange-500/10",
  },
];

const tips = [
  {
    text: "المذاكرة المنتظمة أفضل من المذاكرة المكثفة قبل الامتحان. حاول تذاكر كل يوم ولو شوية بس!",
    emoji: "📚",
  },
  {
    text: "حل الامتحانات السابقة أفضل طريقة للاستعداد. جرّب تحل بتوقيت زي الامتحان الحقيقي.",
    emoji: "⏱️",
  },
  {
    text: "لما تخلص موضوع، حاول تشرحه لزميلك. الشرح أقوى طريقة لتثبيت المعلومة.",
    emoji: "🧠",
  },
  {
    text: "خذ فترات راحة قصيرة كل 25-30 دقيقة. عقلك بيحتاج يرتاح عشان يستوعب أكتر.",
    emoji: "☕",
  },
  {
    text: "ابدأ بالمواد الصعبة الأول وأنت منتبه، وخلي المواد السهلة للآخر.",
    emoji: "💪",
  },
];

export default function DashboardPage() {
  const [showConfetti, setShowConfetti] = useState(false);

  // Check if first login
  useEffect(() => {
    const hasVisited = localStorage.getItem("dof3a_visited");
    if (!hasVisited) {
      setShowConfetti(true);
      localStorage.setItem("dof3a_visited", "true");
    }
  }, []);

  // Random tip for today (stable per day)
  const todayTip = useMemo(() => {
    const dayOfYear = Math.floor(
      (Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) /
        86400000
    );
    return tips[dayOfYear % tips.length];
  }, []);

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full">
      <Confetti trigger={showConfetti} />

      <div className="mb-6 sm:mb-8 opacity-0 animate-fade-up">
        <h1 className="text-xl sm:text-2xl font-display font-bold text-text-primary mb-1 sm:mb-2">
          أهلاً بيك! 👋
        </h1>
        <p className="text-sm sm:text-base text-text-secondary">
          شنو عايز تذاكر اليوم؟
        </p>
      </div>

      <div className="mb-6 sm:mb-8 opacity-0 animate-fade-up stagger-1">
        <UsageCredits />
        <Link href="/billing" className="mt-3 inline-flex items-center gap-2 rounded-lg py-2 text-sm text-primary-400 hover:underline focus-visible:ring-2 focus-visible:ring-primary-500">
          الاشتراك في دفعة مميز وإدارة المدفوعات
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 mb-6 sm:mb-8">
        {quickActions.map((action, i) => {
          const Icon = action.icon;
          return (
            <Link
              key={action.href}
              href={action.href}
              className={`glass rounded-2xl p-4 sm:p-6 hover:bg-bg-hover transition-all group card-hover-lift opacity-0 animate-fade-up stagger-${
                i + 2
              }`}
            >
              <div className="flex items-start justify-between">
                <div>
                  <div
                    className={`inline-flex p-2.5 sm:p-3 rounded-xl ${action.color} mb-3 sm:mb-4 group-hover:scale-110 transition-transform`}
                  >
                    <Icon className="h-5 w-5 sm:h-6 sm:w-6" />
                  </div>
                  <h3 className="font-display font-bold text-text-primary text-base sm:text-lg mb-1">
                    {action.title}
                  </h3>
                  <p className="text-text-muted text-xs sm:text-sm">
                    {action.description}
                  </p>
                </div>
                <ArrowLeft className="h-5 w-5 text-text-muted group-hover:text-primary-400 transition-colors mt-2 shrink-0" />
              </div>
            </Link>
          );
        })}
      </div>

      {/* Redesigned Tip of the Day */}
      <div className="relative overflow-hidden rounded-2xl opacity-0 animate-fade-up stagger-6">
        {/* Gradient background */}
        <div className="absolute inset-0 bg-gradient-to-l from-primary-500/20 via-accent-500/10 to-primary-600/20" />
        <div className="absolute inset-0 geo-pattern opacity-50" />

        <div className="relative p-5 sm:p-6 flex items-start gap-4">
          {/* Animated icon */}
          <div className="shrink-0 w-12 h-12 sm:w-14 sm:h-14 rounded-2xl btn-gradient flex items-center justify-center animate-float">
            <span className="text-2xl">{todayTip.emoji}</span>
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-2">
              <Lightbulb className="h-4 w-4 text-primary-400" />
              <h3 className="text-sm font-display font-bold text-primary-400">
                نصيحة اليوم
              </h3>
              <Sparkles className="h-3.5 w-3.5 text-accent-400" />
            </div>
            <p className="text-sm sm:text-base text-text-primary leading-relaxed">
              {todayTip.text}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
