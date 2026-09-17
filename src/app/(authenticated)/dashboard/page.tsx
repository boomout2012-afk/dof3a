"use client";

import Link from "next/link";
import {
  MessageCircle,
  ClipboardList,
  BookOpen,
  FileText,
  ArrowLeft,
  Lightbulb,
} from "lucide-react";
import { useProfile } from "@/contexts/UserProfileContext";
import StudyArtwork from "@/components/StudyArtwork";
import UsageCredits from "@/components/dashboard/UsageCredits";

const actions = [
  {
    href: "/chat",
    icon: MessageCircle,
    title: "نفهمها سوا",
    description: "اسأل عن أي فكرة واقفة معاك.",
    link: "ابدأ محادثة",
    tone: "mint",
  },
  {
    href: "/quiz",
    icon: ClipboardList,
    title: "جرّب مستواك",
    description: "حل أسئلة وراجع إجاباتك.",
    link: "امتحان جديد",
    tone: "peach",
  },
  {
    href: "/guides",
    icon: BookOpen,
    title: "لمّ المهم",
    description: "ملخص مرتب لأي موضوع.",
    link: "جهّز ملخص",
    tone: "blue",
  },
  {
    href: "/exams",
    icon: FileText,
    title: "تدرّب للشهادة",
    description: "ارجع لأوراق السنوات السابقة.",
    link: "تصفّح الأوراق",
    tone: "yellow",
  },
];

export default function DashboardPage() {
  const { profile, subjects } = useProfile();
  const selected = subjects.filter((subject) =>
    profile?.selectedSubjects.includes(subject.id),
  );
  const firstName = profile?.fullName?.trim().split(/\s+/)[0];
  return (
    <div className="p-4 sm:p-7 max-w-6xl mx-auto w-full">
      <section className="dashboard-welcome">
        <div>
          <span className="eyebrow">مساحتك للمذاكرة</span>
          <h1>
            أهلاً {firstName || "بيك"}،<br />
            نبدأ بشنو اليوم؟
          </h1>
          <p>
            مش لازم تفهم كل حاجة مرة واحدة.
            <br />
            ابدأ بسؤال، وخلي الباقي علينا سوا.
          </p>
          <Link href="/chat" className="primary-button">
            اسأل أول سؤال <ArrowLeft size={18} />
          </Link>
        </div>
        <StudyArtwork compact />
      </section>
      <section className="mt-6" aria-label="رصيد المذاكرة">
        <UsageCredits />
        <Link
          href="/billing"
          className="mt-3 inline-flex items-center gap-2 rounded-lg py-2 text-sm text-primary-400 hover:underline"
        >
          الاشتراك في دفعة مميز وإدارة المدفوعات
          <ArrowLeft aria-hidden="true" size={16} />
        </Link>
      </section>
      <div className="flex justify-between items-center gap-3 mt-9 mb-5">
        <h2 className="font-display font-extrabold text-xl">
          اختار طريقتك للمذاكرة
        </h2>
        <span className="text-xs text-text-secondary">على راحتك ✦</span>
      </div>
      <section className="dashboard-actions" aria-label="أدوات المذاكرة">
        {actions.map((action) => (
          <Link
            key={action.href}
            href={action.href}
            className={"tool-card tone-" + action.tone}
          >
            <action.icon />
            <h3>{action.title}</h3>
            <p>{action.description}</p>
            <span className="tool-link">
              {action.link}
              <ArrowLeft size={15} />
            </span>
          </Link>
        ))}
      </section>
      <div className="dashboard-bottom">
        <section>
          <div className="flex justify-between items-center gap-3">
            <h2 className="font-display font-extrabold text-lg">
              موادك، قريبة منك
            </h2>
            <Link
              href="/onboarding?edit=true"
              className="text-xs text-primary-400 underline underline-offset-4"
            >
              تعديل المواد
            </Link>
          </div>
          <p className="text-xs text-text-secondary mt-3">
            اختار مادة وابدأ محادثة عنها.
          </p>
          <div className="subject-chips">
            {selected.map((subject) => (
              <Link key={subject.id} href={"/chat?subject=" + subject.id}>
                <span aria-hidden="true">{subject.icon}</span>
                {subject.nameAr}
              </Link>
            ))}
          </div>
          {selected.length === 0 && (
            <Link
              href="/onboarding?edit=true"
              className="secondary-button mt-4 text-sm"
            >
              اختار موادك
            </Link>
          )}
        </section>
        <aside className="study-tip">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Lightbulb size={20} />
            فكرة لجلسة مذاكرة أحسن
          </div>
          <p>
            بعد ما تفهم موضوع، جرّب تشرحه بكلامك. لو قدرت تبسّطه، غالباً فهمته
            كويس. ولو وقفت معاك نقطة، اسأل دفعة عنها.
          </p>
          <Link
            href="/progress"
            className="inline-flex items-center gap-2 text-xs font-bold mt-5"
          >
            شوف رحلة تقدّمك <ArrowLeft size={14} />
          </Link>
        </aside>
      </div>
    </div>
  );
}
