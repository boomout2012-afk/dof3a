"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { GraduationCap, Loader2 } from "lucide-react";

function getPasswordStrength(password: string): {
  level: "short" | "acceptable" | "good";
  label: string;
  color: string;
  barColor: string;
  width: string;
} {
  if (password.length >= 8) {
    return {
      level: "good",
      label: "جيدة",
      color: "text-teal-400",
      barColor: "bg-teal-500",
      width: "w-full",
    };
  }
  if (password.length >= 6) {
    return {
      level: "acceptable",
      label: "مقبولة",
      color: "text-sand-400",
      barColor: "bg-sand-400",
      width: "w-2/3",
    };
  }
  return {
    level: "short",
    label: "قصيرة جداً",
    color: "text-red-400",
    barColor: "bg-red-500",
    width: "w-1/3",
  };
}

export default function SignupPage() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const supabase = createClient();

  const strength = getPasswordStrength(password);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setPasswordError("");

    if (password.length < 6) {
      setPasswordError("كلمة المرور يجب أن تكون 6 أحرف على الأقل");
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: fullName } } });
    if (error) { setError(error.message); setLoading(false); return; }
    router.push("/onboarding");
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg geo-pattern px-4">
      <div className="w-full max-w-md opacity-0 animate-fade-up">
        <div className="text-center mb-10">
          <Link href="/" className="inline-flex items-center gap-3 mb-5">
            <div className="w-12 h-12 rounded-xl bg-primary-500/10 flex items-center justify-center">
              <GraduationCap className="h-7 w-7 text-primary-400" />
            </div>
            <span className="text-3xl font-display font-bold text-text-primary">دفعة</span>
          </Link>
          <h1 className="text-2xl font-display font-bold text-text-primary">إنشاء حساب جديد</h1>
          <p className="text-text-secondary mt-2">ابدأ رحلة المذاكرة الذكية</p>
        </div>

        <form onSubmit={handleSubmit} className="glass rounded-2xl p-8 space-y-6">
          {error && <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-3 rounded-xl text-sm">{error}</div>}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">الاسم الكامل</label>
            <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-4 py-3 rounded-xl border border-border bg-bg-raised text-text-primary focus:ring-2 focus:ring-primary-500/40 focus:border-primary-600 outline-none transition-all" placeholder="محمد أحمد" required />
          </div>
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">البريد الإلكتروني</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-4 py-3 rounded-xl border border-border bg-bg-raised text-text-primary focus:ring-2 focus:ring-primary-500/40 focus:border-primary-600 outline-none transition-all" placeholder="student@example.com" required dir="ltr" />
          </div>
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">كلمة المرور</label>
            <input
              type="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setPasswordError("");
              }}
              className="w-full px-4 py-3 rounded-xl border border-border bg-bg-raised text-text-primary focus:ring-2 focus:ring-primary-500/40 focus:border-primary-600 outline-none transition-all"
              placeholder="••••••••"
              required
              minLength={6}
              dir="ltr"
            />
            {password.length > 0 && (
              <div className="mt-2">
                <div className="h-1.5 rounded-full bg-bg overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${strength.barColor} ${strength.width}`}
                  />
                </div>
                <p className={`text-xs mt-1 ${strength.color}`}>{strength.label}</p>
              </div>
            )}
            {passwordError && (
              <div className="mt-2 bg-red-500/10 border border-red-500/20 text-red-400 p-2 rounded-lg text-xs">
                {passwordError}
              </div>
            )}
          </div>
          <button type="submit" disabled={loading} className="w-full py-3.5 btn-gradient rounded-xl font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-2">
            {loading && <Loader2 className="h-5 w-5 animate-spin" />}
            {loading ? "جاري التسجيل..." : "إنشاء حساب"}
          </button>
          <p className="text-center text-sm text-text-muted">
            عندك حساب؟{" "}
            <Link href="/auth/login" className="text-primary-400 hover:text-primary-300 font-medium">سجل دخول</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
