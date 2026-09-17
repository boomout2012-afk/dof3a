"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { GraduationCap, Loader2 } from "lucide-react";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const supabase = createClient();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) { setError("البريد الإلكتروني أو كلمة المرور غير صحيحة"); setLoading(false); return; }
    // Only this fixed internal destination can bypass the student landing page.
    const returnToAdmin = new URLSearchParams(window.location.search).get("next") === "/admin/payments";
    router.push(returnToAdmin ? "/admin/payments" : "/dashboard");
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
          <h1 className="text-2xl font-display font-bold text-text-primary">تسجيل الدخول</h1>
          <p className="text-text-secondary mt-2">ارجع لمذاكرتك</p>
        </div>

        <form onSubmit={handleSubmit} className="glass rounded-2xl p-8 space-y-6">
          {error && <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-3 rounded-xl text-sm">{error}</div>}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">البريد الإلكتروني</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-4 py-3 rounded-xl border border-border bg-bg-raised text-text-primary focus:ring-2 focus:ring-primary-500/40 focus:border-primary-600 outline-none transition-all" placeholder="student@example.com" required dir="ltr" />
          </div>
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">كلمة المرور</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-4 py-3 rounded-xl border border-border bg-bg-raised text-text-primary focus:ring-2 focus:ring-primary-500/40 focus:border-primary-600 outline-none transition-all" placeholder="••••••••" required dir="ltr" />
          </div>
          <button type="submit" disabled={loading} className="w-full py-3.5 btn-gradient rounded-xl font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-2">
            {loading && <Loader2 className="h-5 w-5 animate-spin" />}
            {loading ? "جاري الدخول..." : "دخول"}
          </button>
          <p className="text-center text-sm text-text-muted">
            ما عندك حساب؟{" "}
            <Link href="/auth/signup" className="text-primary-400 hover:text-primary-300 font-medium">سجل هنا</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
