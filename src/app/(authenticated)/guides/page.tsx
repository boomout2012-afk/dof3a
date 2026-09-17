"use client";

import PageHeading from "@/components/PageHeading";
import UsageCredits from "@/components/dashboard/UsageCredits";
import { useRouter } from "next/navigation";

import { useState, useEffect, useCallback } from "react";
import { useProfile } from "@/contexts/UserProfileContext";
import {
  BookOpen,
  Loader2,
  ArrowRight,
  PenLine,
  Library,
  ChevronLeft,
} from "lucide-react";
import MathMarkdown from "@/components/MathMarkdown";
import Link from "next/link";

/* ---------- types ---------- */

interface SavedGuide {
  id: string;
  subject_id: string;
  chapter: string | null;
  title: string;
  created_at: string;
  subjects: { name_ar: string; name_en: string; icon: string } | null;
}

type Tab = "generate" | "saved";

/* ---------- component ---------- */

export default function GuidesPage() {
  const router = useRouter();
  const { subjects } = useProfile();

  /* generate state */
  const [error, setError] = useState<string | null>(null);
  const [selectedSubject, setSelectedSubject] = useState("");
  const [topic, setTopic] = useState("");
  const [guide, setGuide] = useState("");
  const [guideId, setGuideId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  /* saved guides state */
  const [tab, setTab] = useState<Tab>("generate");
  const [savedGuides, setSavedGuides] = useState<SavedGuide[]>([]);
  const [savedLoading, setSavedLoading] = useState(false);
  const [savedError, setSavedError] = useState(false);

  /* ---------- generate guide ---------- */

  async function generateGuide() {
    if (!selectedSubject || !topic) return;
    setLoading(true);
    setError(null);
    setGuide("");
    setGuideId(null);

    try {
      const res = await fetch("/api/guide/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subjectId: selectedSubject, topic }),
      });
      if (res.status === 429) {
        const issue = await res.json();
        if (issue.error === "daily_limit_reached") {
          router.push("/limit-reached?feature=guide");
          return;
        }
        throw new Error("طلبات متتالية كثيرة. انتظر شوية وحاول تاني.");
      }
      if (!res.ok) throw new Error("حدث خطأ في إنشاء الملخص. حاول مرة تانية.");
      const data = await res.json();
      setGuide(data.content || "");
      if (data.persistenceStatus === "failed")
        setError(
          "الملخص جاهز، لكن تعذّر حفظه. انسخ المحتوى قبل مغادرة الصفحة.",
        );
      setGuideId(data.guideId ?? null);

      // The generation endpoint records progress exactly once.
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "حدث خطأ في إنشاء الملخص. حاول مرة تانية.",
      );
    } finally {
      setLoading(false);
      window.dispatchEvent(new Event("usage-updated"));
    }
  }

  /* ---------- load saved guides ---------- */

  const loadSavedGuides = useCallback(async () => {
    setSavedLoading(true);
    setSavedError(false);
    try {
      const res = await fetch("/api/guides");
      if (!res.ok) throw new Error("fetch failed");
      const data = await res.json();
      setSavedGuides(data.guides || []);
    } catch {
      setSavedError(true);
    } finally {
      setSavedLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "saved") {
      loadSavedGuides();
    }
  }, [tab, loadSavedGuides]);

  /* ---------- helpers ---------- */

  function formatDate(iso: string) {
    const d = new Date(iso);
    return d.toLocaleDateString("ar-EG", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }

  /* ---------- render ---------- */

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full">
      {/* Page title */}
      <PageHeading
        eyebrow="رتّب أفكارك"
        title="المهم من غير لفّ كتير."
        description="اختار موضوعك، واحصل على ملخص واضح ترجع ليه وقت المراجعة."
        tone="blue"
      />

      {/* Tabs */}
      <div className="flex gap-1 mb-6 p-1 bg-bg-card rounded-xl border border-border w-fit">
        <button
          onClick={() => setTab("generate")}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2 ${
            tab === "generate"
              ? "bg-primary-500/15 text-primary-400"
              : "text-text-secondary hover:text-text-primary"
          }`}
        >
          <PenLine className="h-4 w-4" />
          إنشاء ملخص جديد
        </button>
        <button
          onClick={() => setTab("saved")}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2 ${
            tab === "saved"
              ? "bg-primary-500/15 text-primary-400"
              : "text-text-secondary hover:text-text-primary"
          }`}
        >
          <Library className="h-4 w-4" />
          ملخصاتي
        </button>
      </div>

      {/* ===== GENERATE TAB ===== */}
      {tab === "generate" && (
        <>
          <div className="mb-4">
            <UsageCredits key={guideId || "new"} filter="guide" />
          </div>
          {!guide && !loading && (
            <div className="glass rounded-2xl p-8 opacity-0 animate-fade-up">
              <h2 className="text-lg font-display font-bold text-text-primary mb-6">
                اختار المادة والموضوع
              </h2>

              {/* Subject Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 mb-6">
                {subjects.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setSelectedSubject(s.id)}
                    className={`p-4 rounded-xl border-2 transition-all text-center ${
                      selectedSubject === s.id
                        ? "border-primary-500 bg-primary-500/5"
                        : "border-border bg-bg-card hover:border-border-light"
                    }`}
                  >
                    <span className="text-2xl block mb-1">{s.icon}</span>
                    <span className="text-sm font-medium text-text-primary">
                      {s.nameAr}
                    </span>
                  </button>
                ))}
              </div>

              {/* Topic Input */}
              {selectedSubject && (
                <>
                  <div className="mb-6">
                    <label className="block text-sm font-medium text-text-secondary mb-2">
                      الموضوع أو الفصل
                    </label>
                    <input
                      type="text"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      placeholder="مثال: قانون نيوتن، الدوال، البلاغة..."
                      className="w-full px-4 py-3 rounded-xl border border-border bg-bg-raised text-text-primary focus:ring-2 focus:ring-primary-500/40 focus:border-primary-600 outline-none placeholder-text-muted"
                    />
                  </div>
                  <button
                    onClick={generateGuide}
                    disabled={!topic.trim()}
                    className="w-full py-3 btn-gradient rounded-xl font-display font-bold transition-all disabled:opacity-30"
                  >
                    إنشاء الملخص
                  </button>
                </>
              )}
            </div>
          )}

          {loading && (
            <div className="text-center py-20">
              <Loader2 className="h-12 w-12 animate-spin text-primary-400 mx-auto mb-4" />
              <p className="text-text-secondary text-lg">
                جاري إنشاء الملخص...
              </p>
            </div>
          )}

          {error && !loading && !guide && (
            <div className="glass rounded-2xl p-8 text-center opacity-0 animate-fade-up">
              <p className="text-red-400 text-lg font-bold mb-3">{error}</p>
              <button
                onClick={() => setError(null)}
                className="px-6 py-2.5 rounded-xl border border-border text-text-secondary hover:text-primary-400 hover:border-primary-500/30 transition-all text-sm"
              >
                حاول مرة تانية
              </button>
            </div>
          )}

          {guide && (
            <div>
              <div className="flex items-center justify-between mb-4">
                <button
                  onClick={() => {
                    setGuide("");
                    setTopic("");
                    setGuideId(null);
                  }}
                  className="flex items-center gap-2 text-text-muted hover:text-primary-400 transition-colors"
                >
                  <ArrowRight className="h-4 w-4" />
                  رجوع
                </button>
                {guideId && (
                  <Link
                    href={`/guides/${guideId}`}
                    className="text-sm text-primary-400 hover:text-primary-300 underline"
                  >
                    فتح الملخص المحفوظ
                  </Link>
                )}
              </div>
              <div className="glass rounded-2xl p-8">
                <h2 className="text-xl font-display font-bold text-text-primary mb-6 pb-4 border-b border-border">
                  ملخص: {topic}
                </h2>
                <div className="prose prose-lg max-w-none">
                  <MathMarkdown
                    content={guide}
                    className="prose prose-lg max-w-none"
                  />
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ===== SAVED GUIDES TAB ===== */}
      {tab === "saved" && (
        <div>
          {savedLoading ? (
            <div className="text-center py-16">
              <Loader2 className="h-10 w-10 animate-spin text-primary-400 mx-auto mb-3" />
              <p className="text-text-secondary">جاري التحميل...</p>
            </div>
          ) : savedError ? (
            <div role="alert" className="p-6 text-center">
              <p>تعذّر تحميل الملخصات المحفوظة.</p>
              <button
                onClick={() => loadSavedGuides()}
                className="btn-gradient mt-3 px-4 py-2 rounded-xl"
              >
                إعادة المحاولة
              </button>
            </div>
          ) : savedGuides.length === 0 ? (
            <div className="glass rounded-2xl p-8 text-center">
              <BookOpen className="h-12 w-12 text-text-muted mx-auto mb-4" />
              <p className="text-text-secondary text-lg mb-2">
                لا توجد ملخصات محفوظة
              </p>
              <p className="text-text-muted text-sm">
                أنشئ أول ملخص من تبويب &quot;إنشاء ملخص جديد&quot;
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {savedGuides.map((g) => (
                <Link
                  key={g.id}
                  href={`/guides/${g.id}`}
                  className="glass rounded-xl p-4 flex items-center gap-4 hover:bg-bg-raised/80 transition-colors group block"
                >
                  {/* Subject icon */}
                  <span className="text-2xl shrink-0">
                    {g.subjects?.icon || "📖"}
                  </span>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <p className="text-text-primary font-medium truncate">
                      {g.title}
                    </p>
                    <p className="text-text-muted text-sm">
                      {g.subjects?.name_ar || "مادة غير معروفة"} ·{" "}
                      {formatDate(g.created_at)}
                    </p>
                  </div>

                  {/* Arrow */}
                  <ChevronLeft className="h-5 w-5 text-text-muted group-hover:text-text-secondary transition-colors shrink-0" />
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
