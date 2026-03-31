"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { GraduationCap, Loader2, Mail } from "lucide-react";

export default function SignupPage() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const supabase = createClient();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const { error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: fullName } } });
    if (error) { setError(error.message); setLoading(false); return; }
    setLoading(false);
    setEmailSent(true);
  }

  if (emailSent) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-bg geo-pattern px-4">
        <div className="w-full max-w-md opacity-0 animate-fade-up">
          <div className="text-center">
            <div className="w-20 h-20 rounded-2xl bg-teal-500/10 flex items-center justify-center mx-auto mb-6">
              <Mail className="h-10 w-10 text-teal-400" />
            </div>
            <h1 className="text-2xl font-display font-bold text-text-primary mb-3">
              تحقق من بريدك الإلكتروني
            </h1>
            <p className="text-text-secondary mb-2">
              أرسلنا رابط تأكيد إلى
            </p>
            <p className="text-sand-400 font-medium mb-6 dir-ltr" dir="ltr">
              {email}
            </p>
            <div className="glass rounded-2xl p-6 text-right space-y-3">
              <p className="text-sm text-text-secondary">
                📩 افتح بريدك الإلكتروني واضغط على رابط التأكيد
              </p>
              <p className="text-sm text-text-secondary">
                ⏳ الرابط صالح لمدة 24 ساعة
              </p>
              <p className="text-sm text-text-muted">
                ما وصلك الإيميل؟ تحقق من مجلد الرسائل غير المرغوبة (Spam)
              </p>
            </div>
            <Link
              href="/auth/login"
              className="inline-block mt-6 text-sand-400 hover:text-sand-300 font-medium text-sm"
            >
              العودة لتسجيل الدخول
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg geo-pattern px-4">
      <div className="w-full max-w-md opacity-0 animate-fade-up">
        <div className="text-center mb-10">
          <Link href="/" className="inline-flex items-center gap-3 mb-5">
            <div className="w-12 h-12 rounded-xl bg-sand-500/10 flex items-center justify-center">
              <GraduationCap className="h-7 w-7 text-sand-400" />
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
            <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-4 py-3 rounded-xl border border-border bg-bg-raised text-text-primary focus:ring-2 focus:ring-sand-500/40 focus:border-sand-600 outline-none transition-all" placeholder="محمد أحمد" required />
          </div>
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">البريد الإلكتروني</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-4 py-3 rounded-xl border border-border bg-bg-raised text-text-primary focus:ring-2 focus:ring-sand-500/40 focus:border-sand-600 outline-none transition-all" placeholder="student@example.com" required dir="ltr" />
          </div>
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">كلمة المرور</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-4 py-3 rounded-xl border border-border bg-bg-raised text-text-primary focus:ring-2 focus:ring-sand-500/40 focus:border-sand-600 outline-none transition-all" placeholder="••••••••" required minLength={6} dir="ltr" />
          </div>
          <button type="submit" disabled={loading} className="w-full py-3.5 bg-sand-500 text-bg rounded-xl hover:bg-sand-400 font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-2">
            {loading && <Loader2 className="h-5 w-5 animate-spin" />}
            {loading ? "جاري التسجيل..." : "إنشاء حساب"}
          </button>
          <p className="text-center text-sm text-text-muted">
            عندك حساب؟{" "}
            <Link href="/auth/login" className="text-sand-400 hover:text-sand-300 font-medium">سجل دخول</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
