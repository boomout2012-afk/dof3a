"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { SUBJECTS, type AcademicPath } from "@/lib/constants";
import { GraduationCap, FlaskConical, BookText, Loader2, Check } from "lucide-react";

export default function OnboardingPage() {
  const [path, setPath] = useState<AcademicPath | null>(null);
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [checkingProfile, setCheckingProfile] = useState(true);
  const router = useRouter();
  const supabase = createClient();

  // Redirect already-onboarded users to dashboard
  useEffect(() => {
    async function checkOnboardingStatus() {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          setCheckingProfile(false);
          return;
        }

        const { data } = await supabase
          .from("profiles")
          .select("selected_subjects")
          .eq("id", user.id)
          .single();

        if (data?.selected_subjects && data.selected_subjects.length > 0) {
          router.push("/dashboard");
          return;
        }
      } catch {
        // If check fails, let them proceed with onboarding
      }
      setCheckingProfile(false);
    }

    checkOnboardingStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const availableSubjects = path ? SUBJECTS.filter((s) => s.path === path || s.path === "common") : [];

  function toggleSubject(subjectId: string) {
    setSelectedSubjects((prev) => prev.includes(subjectId) ? prev.filter((s) => s !== subjectId) : [...prev, subjectId]);
  }

  async function handleSubmit() {
    if (!path || selectedSubjects.length === 0) return;
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      await supabase.from("profiles").update({ academic_path: path, selected_subjects: selectedSubjects }).eq("id", user.id);
    }
    router.push("/dashboard");
  }

  if (checkingProfile) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-sand-400" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg geo-pattern px-4 py-12">
      <div className="max-w-2xl mx-auto">
        <div className="text-center mb-14 opacity-0 animate-fade-up">
          <div className="w-16 h-16 rounded-2xl bg-sand-500/10 flex items-center justify-center mx-auto mb-5">
            <GraduationCap className="h-9 w-9 text-sand-400" />
          </div>
          <h1 className="text-3xl font-display font-bold text-text-primary mb-2">أهلاً بيك في دفعة!</h1>
          <p className="text-text-secondary text-lg">خلينا نعرف مسارك الدراسي</p>
        </div>

        <div className="mb-12 opacity-0 animate-fade-up stagger-1">
          <h2 className="text-xl font-display font-bold text-text-primary mb-6">١. اختار مسارك</h2>
          <div className="grid grid-cols-2 gap-4">
            <button onClick={() => { setPath("sciences"); setSelectedSubjects([]); }} className={`p-6 rounded-2xl border-2 transition-all text-center ${path === "sciences" ? "border-sand-500 bg-sand-500/5 glow-sand" : "border-border bg-bg-card hover:border-border-light"}`}>
              <FlaskConical className={`h-12 w-12 mx-auto mb-3 ${path === "sciences" ? "text-sand-400" : "text-text-muted"}`} />
              <span className="text-lg font-display font-bold block text-text-primary">علمي</span>
              <span className="text-sm text-text-muted">Sciences</span>
            </button>
            <button onClick={() => { setPath("arts"); setSelectedSubjects([]); }} className={`p-6 rounded-2xl border-2 transition-all text-center ${path === "arts" ? "border-sand-500 bg-sand-500/5 glow-sand" : "border-border bg-bg-card hover:border-border-light"}`}>
              <BookText className={`h-12 w-12 mx-auto mb-3 ${path === "arts" ? "text-sand-400" : "text-text-muted"}`} />
              <span className="text-lg font-display font-bold block text-text-primary">أدبي</span>
              <span className="text-sm text-text-muted">Arts</span>
            </button>
          </div>
        </div>

        {path && (
          <div className="mb-12 opacity-0 animate-fade-up stagger-2">
            <h2 className="text-xl font-display font-bold text-text-primary mb-6">٢. اختار موادك</h2>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {availableSubjects.map((subject) => {
                const isSelected = selectedSubjects.includes(subject.id);
                return (
                  <button key={subject.id} onClick={() => toggleSubject(subject.id)} className={`p-4 rounded-xl border-2 transition-all relative ${isSelected ? "border-sand-500 bg-sand-500/5" : "border-border bg-bg-card hover:border-border-light"}`}>
                    {isSelected && <Check className="absolute top-2 left-2 h-5 w-5 text-sand-400" />}
                    <span className="text-2xl block mb-2">{subject.icon}</span>
                    <span className="font-medium text-sm block text-text-primary">{subject.nameAr}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {selectedSubjects.length > 0 && (
          <button onClick={handleSubmit} disabled={loading} className="w-full py-4 bg-sand-500 text-bg rounded-xl hover:bg-sand-400 font-display font-bold text-lg transition-all disabled:opacity-50 flex items-center justify-center gap-2 opacity-0 animate-fade-up stagger-3">
            {loading && <Loader2 className="h-5 w-5 animate-spin" />}
            {loading ? "جاري الحفظ..." : "ابدأ المذاكرة"}
          </button>
        )}
      </div>
    </div>
  );
}
