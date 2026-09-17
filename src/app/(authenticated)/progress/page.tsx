"use client";

import PageHeading from "@/components/PageHeading";

import { useState, useEffect } from "react";
import {
  BarChart3,
  MessageCircle,
  ClipboardList,
  BookOpen,
  TrendingUp,
  Clock,
} from "lucide-react";

interface SubjectProgress {
  subject_id: string;
  total_chats: number;
  total_quizzes: number;
  total_guides: number;
  avg_quiz_score: number;
  last_activity_at: string;
  subjects: { name_ar: string; name_en: string; icon: string };
}

interface Activity {
  id: string;
  activity_type: string;
  title: string;
  created_at: string;
}

interface ProgressData {
  activities: Activity[];
  progress: SubjectProgress[];
  stats: { totalChats: number; totalQuizzes: number; totalGuides: number };
}

export default function ProgressPage() {
  const [data, setData] = useState<ProgressData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetch("/api/progress")
      .then((r) => {
        if (!r.ok) throw new Error("Progress unavailable");
        return r.json();
      })
      .then(setData)
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin h-8 w-8 border-4 border-primary-500 border-t-transparent rounded-full" />
      </div>
    );
  }

  if (error)
    return (
      <div role="alert" className="p-8 text-center">
        تعذّر تحميل تقدمك. حاول تحديث الصفحة.
      </div>
    );

  const stats = data?.stats || {
    totalChats: 0,
    totalQuizzes: 0,
    totalGuides: 0,
  };
  const totalActivities =
    stats.totalChats + stats.totalQuizzes + stats.totalGuides;

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full">
      {/* Page title */}
      <PageHeading
        eyebrow="شوف مشوارك"
        title="خطواتك الصغيرة بتفرق."
        description="تابع مذاكرتك ونتائجك، واعرف وين تحتاج تركز أكتر."
        tone="mint"
      />

      {/* Overview Stats */}
      <div className="grid grid-cols-3 gap-3 mb-8">
        <StatCard
          icon={<MessageCircle className="h-5 w-5" />}
          value={stats.totalChats}
          label="أسئلة"
          color="text-primary-400 bg-primary-500/10"
        />
        <StatCard
          icon={<ClipboardList className="h-5 w-5" />}
          value={stats.totalQuizzes}
          label="امتحانات"
          color="text-accent-400 bg-accent-500/10"
        />
        <StatCard
          icon={<BookOpen className="h-5 w-5" />}
          value={stats.totalGuides}
          label="ملخصات"
          color="text-primary-300 bg-primary-300/10"
        />
      </div>

      {/* Subject Progress */}
      {data?.progress && data.progress.length > 0 ? (
        <div className="mb-8">
          <h2 className="font-display font-bold text-lg text-text-primary mb-4 flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-primary-400" />
            تقدمك في كل مادة
          </h2>
          <div className="space-y-3">
            {data.progress.map((p) => (
              <div key={p.subject_id} className="glass rounded-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <span className="font-bold text-text-primary">
                    {p.subjects?.icon} {p.subjects?.name_ar}
                  </span>
                  {p.avg_quiz_score > 0 && (
                    <span className="text-sm bg-accent-500/10 text-accent-400 px-2 py-1 rounded-lg">
                      {Math.round(p.avg_quiz_score)}%
                    </span>
                  )}
                </div>
                <div className="flex gap-4 text-sm text-text-muted">
                  <span>{p.total_chats} أسئلة</span>
                  <span>{p.total_quizzes} امتحانات</span>
                  <span>{p.total_guides} ملخصات</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="glass rounded-2xl p-8 text-center mb-8">
          <TrendingUp className="h-12 w-12 text-text-muted mx-auto mb-3" />
          <p className="text-text-secondary">
            {totalActivities === 0
              ? "ابدأ المذاكرة وسنتتبع تقدمك هنا!"
              : "لا توجد بيانات تقدم بعد"}
          </p>
        </div>
      )}

      {/* Recent Activity */}
      {data?.activities && data.activities.length > 0 && (
        <div>
          <h2 className="font-display font-bold text-lg text-text-primary mb-4 flex items-center gap-2">
            <Clock className="h-5 w-5 text-primary-400" />
            النشاط الأخير
          </h2>
          <div className="space-y-2">
            {data.activities.map((a) => (
              <div
                key={a.id}
                className="glass rounded-xl p-3 flex items-center gap-3"
              >
                <div
                  className={`p-2 rounded-lg ${
                    a.activity_type === "chat"
                      ? "bg-primary-500/10 text-primary-400"
                      : a.activity_type === "quiz"
                        ? "bg-accent-500/10 text-accent-400"
                        : "bg-primary-300/10 text-primary-300"
                  }`}
                >
                  {a.activity_type === "chat" ? (
                    <MessageCircle className="h-4 w-4" />
                  ) : a.activity_type === "quiz" ? (
                    <ClipboardList className="h-4 w-4" />
                  ) : (
                    <BookOpen className="h-4 w-4" />
                  )}
                </div>
                <div className="flex-1">
                  <p className="text-sm font-medium text-text-primary">
                    {a.title || activityLabel(a.activity_type)}
                  </p>
                  <p className="text-xs text-text-muted">
                    {formatTime(a.created_at)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({
  icon,
  value,
  label,
  color,
}: {
  icon: React.ReactNode;
  value: number;
  label: string;
  color: string;
}) {
  return (
    <div className="glass rounded-xl p-4 text-center">
      <div className={`inline-flex p-2 rounded-lg ${color} mb-2`}>{icon}</div>
      <p className="text-2xl font-display font-bold text-text-primary">
        {value}
      </p>
      <p className="text-xs text-text-muted">{label}</p>
    </div>
  );
}

function activityLabel(type: string) {
  switch (type) {
    case "chat":
      return "سؤال في المحادثة";
    case "quiz":
      return "امتحان تجريبي";
    case "guide":
      return "ملخص دراسي";
    default:
      return "نشاط";
  }
}

function formatTime(iso: string) {
  const date = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return "الآن";
  if (diffMins < 60) return `منذ ${diffMins} دقيقة`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `منذ ${diffHours} ساعة`;
  const diffDays = Math.floor(diffHours / 24);
  return `منذ ${diffDays} يوم`;
}
