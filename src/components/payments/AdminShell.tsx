"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, LogOut, ShieldCheck } from "lucide-react";
import ThemeToggle from "@/components/ThemeToggle";
import LogoMark from "@/components/LogoMark";
import { createClient } from "@/lib/supabase/client";
import { ActionButton, Notice } from "@/components/payments/ui";

export function AdminShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setError("");
    try {
      const { error: signOutError } = await createClient().auth.signOut({
        scope: "local",
      });
      if (signOutError) throw signOutError;
      router.replace("/auth/login?next=/admin/payments");
      router.refresh();
    } catch {
      setError("تعذّر تسجيل الخروج. حاول مرة أخرى.");
      setSigningOut(false);
    }
  }

  return (
    <div dir="rtl" className="min-h-screen bg-bg">
      <a
        href="#admin-content"
        className="sr-only rounded-lg bg-bg-card p-3 text-primary-600 focus:not-sr-only focus:absolute focus:z-50 focus:m-3"
      >
        الانتقال إلى المحتوى
      </a>
      <header className="border-b border-border bg-bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link
            href="/admin/payments"
            className="flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
          >
            <LogoMark size={48} className="rounded-xl" />
            <span>
              <span className="block font-display text-lg font-bold text-text-primary">
                إدارة دفعة
              </span>
              <span className="block text-xs leading-6 text-text-secondary">
                المدفوعات والاشتراكات
              </span>
            </span>
          </Link>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <Link
              href="/dashboard"
              className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm text-text-secondary hover:bg-bg-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            >
              العودة إلى الموقع{" "}
              <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
            </Link>
            <ThemeToggle />
            <ActionButton
              secondary
              busy={signingOut}
              onClick={() => void signOut()}
            >
              <LogOut aria-hidden="true" className="h-4 w-4" />
              تسجيل الخروج
            </ActionButton>
          </div>
        </div>
      </header>
      {error && (
        <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6">
          <Notice error>{error}</Notice>
        </div>
      )}
      <main id="admin-content" tabIndex={-1} className="outline-none">
        {children}
      </main>
    </div>
  );
}
