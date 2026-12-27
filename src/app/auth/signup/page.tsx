"use client";

import { useEffect, useState } from "react";
import AuthShell from "@/components/AuthShell";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Loader2 } from "lucide-react";

const MIN_PASSWORD_LENGTH = 10;

function getPasswordStrength(password: string): {
  level: "short" | "acceptable" | "good";
  label: string;
  color: string;
  barColor: string;
  width: string;
} {
  const length = Array.from(password).length;
  if (length >= MIN_PASSWORD_LENGTH + 2) {
    return {
      level: "good",
      label: "جيدة",
      color: "text-teal-400",
      barColor: "bg-teal-500",
      width: "w-full",
    };
  }
  if (length >= MIN_PASSWORD_LENGTH) {
    return {
      level: "acceptable",
      label: "مقبولة",
      color: "text-accent-400",
      barColor: "bg-accent-400",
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
  const [billingIntent, setBillingIntent] = useState(false);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  useEffect(() => setBillingIntent(new URLSearchParams(window.location.search).get("next") === "/billing"), []);
  const router = useRouter();
  const supabase = createClient();

  const strength = getPasswordStrength(password);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setError("");
    setPasswordError("");

    if (Array.from(password).length < MIN_PASSWORD_LENGTH) {
      setPasswordError(`كلمة المرور يجب أن تكون ${MIN_PASSWORD_LENGTH} أحرف على الأقل`);
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName } },
      });
      if (error) {
        if (error.code === "weak_password") {
          setPasswordError("اختر كلمة مرور أطول وفريدة لم تستخدمها من قبل.");
          return;
        }
        setError(error.message);
        return;
      }
      if (!data.session) {
        setConfirmationEmail(email);
        setPassword("");
        return;
      }
      router.push(
        new URLSearchParams(window.location.search).get("next") === "/billing"
          ? "/onboarding?next=/billing"
          : "/onboarding",
      );
    } catch {
      setError("تعذر الاتصال. تحقق من الإنترنت وحاول مجدداً.");
    } finally {
      setLoading(false);
    }
  }

  if (confirmationEmail) {
    return (
      <AuthShell
        title="راجع بريدك الإلكتروني"
        description="باقي خطوة واحدة لتفعيل حسابك."
      >
        <div className="space-y-5">
          <div
            role="status"
            className="rounded-xl border border-primary-500/20 bg-primary-500/10 p-4 text-text-secondary space-y-2"
          >
            <p>
              افتح رسالة التأكيد المرسلة إلى{" "}
              <span dir="ltr" className="block my-1 font-medium break-all">{confirmationEmail}</span>
              {" "}واضغط على رابط تفعيل الحساب.
            </p>
            <p className="text-sm">
              إذا لم تجد الرسالة، راجع مجلد البريد غير المرغوب فيه. بعد التأكيد، سجّل دخولك لإكمال اختيار موادك.
            </p>
          </div>
          <Link
            href={billingIntent ? "/auth/login?next=/billing" : "/auth/login"}
            className="block w-full py-3.5 btn-gradient rounded-xl font-bold text-center"
          >
            سجل دخول بعد تأكيد البريد
          </Link>
          <button
            type="button"
            onClick={() => setConfirmationEmail(null)}
            className="w-full text-sm text-text-muted hover:text-text-primary"
          >
            تعديل البريد الإلكتروني
          </button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="أول خطوة لطريقك"
      description="اعمل حسابك، وخلي مذاكرتك كلها في مكان واحد."
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div role="alert" className="bg-red-500/10 border border-red-500/20 text-red-400 p-3 rounded-xl text-sm">
            {error}
          </div>
        )}
        <div>
          <label
            htmlFor="full-name"
            className="block text-sm font-medium text-text-secondary mb-2"
          >
            الاسم الكامل
          </label>
          <input
            id="full-name"
            autoComplete="name"
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full px-4 py-3 rounded-xl border border-border bg-bg-raised text-text-primary focus:ring-2 focus:ring-primary-500/40 focus:border-primary-600 outline-none transition-all"
            placeholder="محمد أحمد"
            required
          />
        </div>
        <div>
          <label
            htmlFor="email"
            className="block text-sm font-medium text-text-secondary mb-2"
          >
            البريد الإلكتروني
          </label>
          <input
            id="email"
            autoComplete="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-4 py-3 rounded-xl border border-border bg-bg-raised text-text-primary focus:ring-2 focus:ring-primary-500/40 focus:border-primary-600 outline-none transition-all"
            placeholder="student@example.com"
            required
            dir="ltr"
          />
        </div>
        <div>
          <label
            htmlFor="password"
            className="block text-sm font-medium text-text-secondary mb-2"
          >
            كلمة المرور
          </label>
          <input
            id="password"
            autoComplete="new-password"
            type="password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setPasswordError("");
            }}
            className="w-full px-4 py-3 rounded-xl border border-border bg-bg-raised text-text-primary focus:ring-2 focus:ring-primary-500/40 focus:border-primary-600 outline-none transition-all"
            placeholder="••••••••"
            required
            minLength={MIN_PASSWORD_LENGTH}
            aria-describedby="password-hint"
            aria-invalid={Boolean(passwordError)}
            dir="ltr"
          />
          <p id="password-hint" className="mt-1 text-xs text-text-muted">
            استخدم {MIN_PASSWORD_LENGTH} أحرف على الأقل.
          </p>
          {password.length > 0 && (
            <div className="mt-2">
              <div className="h-1.5 rounded-full bg-bg overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${strength.barColor} ${strength.width}`}
                />
              </div>
              <p className={`text-xs mt-1 ${strength.color}`}>
                {strength.label}
              </p>
            </div>
          )}
          {passwordError && (
            <div role="alert" className="mt-2 bg-red-500/10 border border-red-500/20 text-red-400 p-2 rounded-lg text-xs">
              {passwordError}
            </div>
          )}
        </div>
        <p className="text-xs leading-6 text-text-muted">
          بإنشاء الحساب توافق على{" "}
          <Link href="/terms" className="text-primary-400 hover:text-primary-300 underline underline-offset-4">الشروط والأحكام</Link>
          {" "}و{" "}
          <Link href="/privacy" className="text-primary-400 hover:text-primary-300 underline underline-offset-4">سياسة الخصوصية</Link>.
          إذا كان عمرك أقل من ١٨ سنة، استخدم دفعة بعلم ولي أمرك.
        </p>
        <button
          type="submit"
          disabled={loading}
          className="w-full py-3.5 btn-gradient rounded-xl font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {loading && <Loader2 className="h-5 w-5 animate-spin" />}
          {loading ? "جاري التسجيل..." : "إنشاء حساب"}
        </button>
        <p className="text-center text-sm text-text-muted">
          عندك حساب؟{" "}
          <Link
            href={billingIntent ? "/auth/login?next=/billing" : "/auth/login"}
            className="text-primary-400 hover:text-primary-300 font-medium"
          >
            سجل دخول
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
