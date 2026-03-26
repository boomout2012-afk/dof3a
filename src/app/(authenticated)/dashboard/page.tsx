"use client";

import Link from "next/link";
import { MessageCircle, ClipboardList, BookOpen, FileText, ArrowLeft } from "lucide-react";

const quickActions = [
  { href: "/chat", icon: MessageCircle, title: "اسأل سؤال", description: "اسأل عن أي موضوع في المنهج", color: "text-sand-400 bg-sand-500/10" },
  { href: "/quiz", icon: ClipboardList, title: "امتحان تجريبي", description: "اختبر نفسك بأسئلة الشهادة", color: "text-teal-400 bg-teal-500/10" },
  { href: "/guides", icon: BookOpen, title: "ملخص دراسي", description: "احصل على ملخص لأي فصل", color: "text-sand-300 bg-sand-300/10" },
  { href: "/exams", icon: FileText, title: "أوراق سابقة", description: "حل امتحانات السنوات السابقة", color: "text-orange-400 bg-orange-500/10" },
];

export default function DashboardPage() {
  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full">
      <div className="mb-6 sm:mb-8 opacity-0 animate-fade-up">
        <h1 className="text-xl sm:text-2xl font-display font-bold text-text-primary mb-1 sm:mb-2">أهلاً بيك! 👋</h1>
        <p className="text-sm sm:text-base text-text-secondary">شنو عايز تذاكر اليوم؟</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 mb-6 sm:mb-8">
        {quickActions.map((action, i) => {
          const Icon = action.icon;
          return (
            <Link key={action.href} href={action.href} className={`glass rounded-2xl p-4 sm:p-6 hover:bg-bg-hover transition-all group opacity-0 animate-fade-up stagger-${i + 1}`}>
              <div className="flex items-start justify-between">
                <div>
                  <div className={`inline-flex p-2.5 sm:p-3 rounded-xl ${action.color} mb-3 sm:mb-4 group-hover:scale-110 transition-transform`}>
                    <Icon className="h-5 w-5 sm:h-6 sm:w-6" />
                  </div>
                  <h3 className="font-display font-bold text-text-primary text-base sm:text-lg mb-1">{action.title}</h3>
                  <p className="text-text-muted text-xs sm:text-sm">{action.description}</p>
                </div>
                <ArrowLeft className="h-5 w-5 text-text-muted group-hover:text-sand-400 transition-colors mt-2 shrink-0" />
              </div>
            </Link>
          );
        })}
      </div>

      <div className="rounded-2xl p-4 sm:p-6 bg-gradient-to-l from-sand-600/20 to-sand-800/10 border border-sand-700/20 opacity-0 animate-fade-up stagger-5">
        <h3 className="text-base sm:text-lg font-display font-bold text-sand-300 mb-1 sm:mb-2">نصيحة اليوم</h3>
        <p className="text-sm sm:text-base text-text-secondary leading-relaxed">المذاكرة المنتظمة أفضل من المذاكرة المكثفة قبل الامتحان. حاول تذاكر كل يوم ولو شوية بس!</p>
      </div>
    </div>
  );
}
