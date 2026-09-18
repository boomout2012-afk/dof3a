"use client";

import { useEffect, useState } from "react";
import AuthShell from "@/components/AuthShell";

import Link from "next/link";
import { isLoginDestination } from "@/lib/auth/login-destination";
import { Loader2 } from "lucide-react";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [navigating, setNavigating] = useState(false);
  const [billingIntent, setBillingIntent] = useState(false);
  useEffect(() => setBillingIntent(new URLSearchParams(window.location.search).get("next") === "/billing"), []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading || navigating) return;
    setError("");
    setLoading(true);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20_000);
    try {
      const params = new URLSearchParams(window.location.search);
      const response = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, next: params.get("next") || "", section: params.get("section") || "" }),
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok) {
        setError(typeof result.message === "string" ? result.message : "تعذر تسجيل الدخول. حاول مجدداً.");
        return;
      }
      if (!isLoginDestination(result.destination)) throw new Error("invalid_destination");
      // A new document discards router/provider state from any prior account.
      // Ordinary navigation after this authentication boundary remains client-side.
      setNavigating(true);
      window.location.replace(result.destination);
    } catch {
      setNavigating(false);
      setError(controller.signal.aborted ? "استغرق الدخول وقتاً طويلاً. تحقق من الاتصال وحاول مجدداً." : "تعذر الاتصال. تحقق من الإنترنت وحاول مجدداً.");
    } finally {
      window.clearTimeout(timeout);
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="حلو إنك رجعت!"
      description="سجّل دخولك وكمّل من آخر سؤال وقفت عنده."
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div role="alert" className="bg-red-500/10 border border-red-500/20 text-red-400 p-3 rounded-xl text-sm">
            {error}
          </div>
        )}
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
            maxLength={254}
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
            autoComplete="current-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-4 py-3 rounded-xl border border-border bg-bg-raised text-text-primary focus:ring-2 focus:ring-primary-500/40 focus:border-primary-600 outline-none transition-all"
            placeholder="••••••••"
            required
            maxLength={1024}
            dir="ltr"
          />
        </div>
        <button
          type="submit"
          disabled={loading || navigating}
          className="w-full py-3.5 btn-gradient rounded-xl font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {(loading || navigating) && <Loader2 className="h-5 w-5 animate-spin" />}
          {loading || navigating ? "جاري الدخول..." : "دخول"}
        </button>
        <p className="text-center text-sm text-text-muted">
          ما عندك حساب؟{" "}
          <Link
            href={billingIntent ? "/auth/signup?next=/billing" : "/auth/signup"}
            className="text-primary-400 hover:text-primary-300 font-medium"
          >
            سجل هنا
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
