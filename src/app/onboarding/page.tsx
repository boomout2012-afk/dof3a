"use client";

import Brand from "@/components/Brand";
import ThemeToggle from "@/components/ThemeToggle";
import PageHeading from "@/components/PageHeading";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { SUBJECTS, type AcademicPath } from "@/lib/constants";
import {
  GraduationCap,
  FlaskConical,
  BookText,
  Loader2,
  Check,
} from "lucide-react";

export default function OnboardingPage() {
  const [path, setPath] = useState<AcademicPath | null>(null);
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [checkingProfile, setCheckingProfile] = useState(true);
  const router = useRouter();
  const [error, setError] = useState("");

  // Setup is a one-time choice. Existing students add subjects in settings.
  useEffect(() => {
    const controller = new AbortController();
    async function checkProfile() {
      try {
        const response = await fetch("/api/profile", { signal: controller.signal, cache: "no-store" });
        if (response.status === 401) { router.replace("/auth/login"); return; }
        if (!response.ok) throw new Error("تعذّر تحميل حسابك. أعد تحميل الصفحة للمحاولة مجدداً.");
        const identity = await response.json();
        if (identity.role) { router.replace("/admin"); return; }
        if (!identity.profile) throw new Error("تعذّر تحميل بيانات الدراسة.");
        if (identity.profile.selected_subjects?.length) {
          router.replace(new URLSearchParams(window.location.search).get("next") === "/billing" ? "/billing" : "/settings#study-subjects"); return;
        }
        setCheckingProfile(false);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "تعذّر الاتصال.");
      }
    }
    void checkProfile();
    return () => controller.abort();
  }, [router]);

  const availableSubjects = path
    ? SUBJECTS.filter((s) => s.path === path || s.path === "common")
    : [];

  function toggleSubject(subjectId: string) {
    setSelectedSubjects((prev) =>
      prev.includes(subjectId)
        ? prev.filter((s) => s !== subjectId)
        : [...prev, subjectId],
    );
  }

  async function handleSubmit() {
    if (!path || selectedSubjects.length === 0) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/profile/study", { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ academicPath: path, selectedSubjects }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "تعذّر حفظ الاختيارات.");
      window.location.replace(new URLSearchParams(window.location.search).get("next") === "/billing" ? "/billing" : "/dashboard");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "تعذّر الاتصال. حاول تاني."); }
    finally { setLoading(false); }
  }

  if (checkingProfile) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        {error ? <div role="alert" className="p-6 text-center"><p>{error}</p><button className="primary-button mt-4" onClick={() => window.location.reload()}>إعادة المحاولة</button></div> : <Loader2 className="h-8 w-8 animate-spin text-primary-400" />}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg px-4 py-8">
      <div className="max-w-2xl mx-auto">
        <div className="flex justify-between items-center mb-10">
          <Brand />
          <ThemeToggle />
        </div>
        <PageHeading
          eyebrow="نجهّز مساحتك"
          title="مذاكرة على مقاسك."
          description="اختار مسارك بعناية؛ بيكون ثابت بعد البداية. تقدر تضيف مواد من نفس المسار لاحقاً."
          tone="mint"
        />

        <div className="mb-12 opacity-0 animate-fade-up stagger-1">
          <h2 className="text-xl font-display font-bold text-text-primary mb-6">
            ١. اختار مسارك
          </h2>
          <div className="grid grid-cols-2 gap-4">
            <button
              aria-pressed={path === "sciences"}
              onClick={() => {
                setPath("sciences");
                setSelectedSubjects([]);
              }}
              className={`p-6 rounded-2xl border-2 transition-all text-center ${path === "sciences" ? "border-primary-500 bg-primary-500/5 glow-primary" : "border-border bg-bg-card hover:border-border-light"}`}
            >
              <FlaskConical
                className={`h-12 w-12 mx-auto mb-3 ${path === "sciences" ? "text-primary-400" : "text-text-muted"}`}
              />
              <span className="text-lg font-display font-bold block text-text-primary">
                علمي
              </span>
              <span className="text-sm text-text-muted">Sciences</span>
            </button>
            <button
              aria-pressed={path === "arts"}
              onClick={() => {
                setPath("arts");
                setSelectedSubjects([]);
              }}
              className={`p-6 rounded-2xl border-2 transition-all text-center ${path === "arts" ? "border-primary-500 bg-primary-500/5 glow-primary" : "border-border bg-bg-card hover:border-border-light"}`}
            >
              <BookText
                className={`h-12 w-12 mx-auto mb-3 ${path === "arts" ? "text-primary-400" : "text-text-muted"}`}
              />
              <span className="text-lg font-display font-bold block text-text-primary">
                أدبي
              </span>
              <span className="text-sm text-text-muted">Arts</span>
            </button>
          </div>
        </div>

        {path && (
          <div className="mb-12 opacity-0 animate-fade-up stagger-2">
            <h2 className="text-xl font-display font-bold text-text-primary mb-6">
              ٢. اختار موادك
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {availableSubjects.map((subject) => {
                const isSelected = selectedSubjects.includes(subject.id);
                return (
                  <button
                    key={subject.id}
                    aria-pressed={isSelected}
                    onClick={() => toggleSubject(subject.id)}
                    className={`p-4 rounded-xl border-2 transition-all relative ${isSelected ? "border-primary-500 bg-primary-500/5" : "border-border bg-bg-card hover:border-border-light"}`}
                  >
                    {isSelected && (
                      <Check className="absolute top-2 left-2 h-5 w-5 text-primary-400" />
                    )}
                    <span className="text-2xl block mb-2">{subject.icon}</span>
                    <span className="font-medium text-sm block text-text-primary">
                      {subject.nameAr}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {error && <p role="alert" className="mb-4 text-error">{error}</p>}
        {selectedSubjects.length > 0 && (
          <button
            onClick={handleSubmit}
            disabled={loading}
            className="w-full py-4 btn-gradient rounded-xl font-display font-bold text-lg transition-all disabled:opacity-50 flex items-center justify-center gap-2 opacity-0 animate-fade-up stagger-3"
          >
            {loading && <Loader2 className="h-5 w-5 animate-spin" />}
            {loading ? "جاري الحفظ..." : "ابدأ المذاكرة"}
          </button>
        )}
      </div>
    </div>
  );
}
