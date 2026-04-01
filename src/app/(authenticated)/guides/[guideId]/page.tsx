"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { BookOpen, Loader2, ArrowRight, AlertCircle } from "lucide-react";
import MathMarkdown from "@/components/MathMarkdown";

interface GuideDetail {
  id: string;
  subject_id: string;
  chapter: string | null;
  title: string;
  content: string;
  created_at: string;
  subjects: { name_ar: string; name_en: string; icon: string } | null;
}

export default function GuideViewPage() {
  const params = useParams();
  const router = useRouter();
  const guideId = params.guideId as string;

  const [guide, setGuide] = useState<GuideDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadGuide() {
      try {
        const res = await fetch(`/api/guides/${guideId}`);
        if (!res.ok) {
          if (res.status === 404) {
            setError("الملخص غير موجود");
          } else if (res.status === 401) {
            setError("يجب تسجيل الدخول لعرض هذا الملخص");
          } else {
            setError("حدث خطأ في تحميل الملخص");
          }
          return;
        }
        const data = await res.json();
        setGuide(data.guide);
      } catch {
        setError("حدث خطأ في تحميل الملخص");
      } finally {
        setLoading(false);
      }
    }

    loadGuide();
  }, [guideId]);

  function formatDate(iso: string) {
    const d = new Date(iso);
    return d.toLocaleDateString("ar-EG", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }

  if (loading) {
    return (
      <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full text-center py-20">
        <Loader2 className="h-12 w-12 animate-spin text-primary-400 mx-auto mb-4" />
        <p className="text-text-secondary text-lg">جاري تحميل الملخص...</p>
      </div>
    );
  }

  if (error || !guide) {
    return (
      <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full">
        <button
          onClick={() => router.push("/guides")}
          className="flex items-center gap-2 text-text-muted hover:text-primary-400 mb-6 transition-colors"
        >
          <ArrowRight className="h-4 w-4" />
          العودة للملخصات
        </button>
        <div className="glass rounded-2xl p-8 text-center">
          <AlertCircle className="h-12 w-12 text-red-400 mx-auto mb-4" />
          <p className="text-text-secondary text-lg">
            {error || "حدث خطأ في تحميل الملخص"}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full">
      {/* Back button */}
      <button
        onClick={() => router.push("/guides")}
        className="flex items-center gap-2 text-text-muted hover:text-primary-400 mb-6 transition-colors"
      >
        <ArrowRight className="h-4 w-4" />
        العودة للملخصات
      </button>

      {/* Guide content card */}
      <div className="glass rounded-2xl p-8">
        {/* Header */}
        <div className="flex items-start gap-3 mb-6 pb-4 border-b border-border">
          <span className="text-3xl shrink-0">
            {guide.subjects?.icon || "📖"}
          </span>
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-display font-bold text-text-primary mb-1">
              {guide.title}
            </h1>
            <p className="text-text-muted text-sm">
              {guide.subjects?.name_ar || "مادة غير معروفة"}
              {guide.chapter && ` · ${guide.chapter}`}
              {" · "}
              {formatDate(guide.created_at)}
            </p>
          </div>
        </div>

        {/* Content */}
        <MathMarkdown
          content={guide.content}
          className="prose prose-lg max-w-none"
        />
      </div>
    </div>
  );
}
