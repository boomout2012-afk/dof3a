"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  GraduationCap,
  MessageCircle,
  ClipboardList,
  BookOpen,
  LayoutDashboard,
  FileText,
  LogOut,
  Loader2,
  Settings,
  BarChart3,
  User,
  ChevronUp,
  X,
  CreditCard,
} from "lucide-react";
import {
  UserProfileProvider,
  useProfile,
} from "@/contexts/UserProfileContext";
import { createClient } from "@/lib/supabase/client";
import ThemeToggle from "@/components/ThemeToggle";

const navItems = [
  { href: "/dashboard", label: "الرئيسية", icon: LayoutDashboard },
  { href: "/chat", label: "اسأل", icon: MessageCircle },
  { href: "/quiz", label: "امتحان", icon: ClipboardList },
  { href: "/guides", label: "ملخصات", icon: BookOpen },
  { href: "/exams", label: "أوراق سابقة", icon: FileText },
];

const userItems = [
  { href: "/billing", label: "الاشتراك والمدفوعات", icon: CreditCard },
  { href: "/progress", label: "تقدمي", icon: BarChart3 },
  { href: "/settings", label: "الإعدادات", icon: Settings },
];

export default function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <UserProfileProvider>
      <AuthenticatedLayoutInner>{children}</AuthenticatedLayoutInner>
    </UserProfileProvider>
  );
}

function AuthenticatedLayoutInner({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { loading, profile } = useProfile();
  const [desktopMenuOpen, setDesktopMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const desktopMenuRef = useRef<HTMLDivElement>(null);

  // Close desktop popup on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (desktopMenuRef.current && !desktopMenuRef.current.contains(e.target as Node)) {
        setDesktopMenuOpen(false);
      }
    }
    if (desktopMenuOpen) {
      document.addEventListener("mousedown", handleClick);
      return () => document.removeEventListener("mousedown", handleClick);
    }
  }, [desktopMenuOpen]);

  // Close menus on route change
  useEffect(() => {
    setDesktopMenuOpen(false);
    setMobileMenuOpen(false);
  }, [pathname]);

  async function handleLogout() {
    const supabase = createClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error("[layout] signOut failed:", error.message);
    }
    router.push("/auth/login");
  }

  function isActive(href: string) {
    return (
      pathname === href ||
      (href !== "/dashboard" && pathname.startsWith(href))
    );
  }

  const isUserPage = isActive("/progress") || isActive("/settings") || isActive("/billing") || isActive("/admin/payments");

  return (
    <div className="h-dvh flex flex-col bg-bg overflow-hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
      {/* ── Header ── */}
      <header className="shrink-0 glass border-b border-border z-50">
        <div className="px-4 py-3 flex items-center justify-between">
          <Link href="/dashboard" className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-primary-500/10 flex items-center justify-center">
              <GraduationCap className="h-5 w-5 text-primary-400" />
            </div>
            <span className="text-xl font-display font-bold text-text-primary">
              دفعة
            </span>
          </Link>
          <ThemeToggle />
        </div>
      </header>

      {loading ? (
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary-400" />
        </div>
      ) : (
        <div className="flex-1 flex overflow-hidden">
          {/* ── Desktop Sidebar ── */}
          <aside className="hidden md:flex flex-col shrink-0 w-64 bg-bg-raised border-l border-border p-4 order-0">
            <nav className="space-y-1.5 mt-2">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${
                      isActive(item.href)
                        ? "bg-primary-500/10 text-primary-400 font-medium"
                        : "text-text-secondary hover:bg-bg-hover hover:text-text-primary"
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            {/* Desktop User Footer — small popup on click */}
            <div className="mt-auto pt-4 border-t border-border relative" ref={desktopMenuRef}>
              {/* Desktop popup — small, no backdrop */}
              {desktopMenuOpen && (
                <div className="absolute bottom-full mb-2 left-2 right-2 z-50 bg-bg-card border border-border rounded-2xl p-2 shadow-xl shadow-black/10 animate-fade-in">
                  {userItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all text-sm ${
                          isActive(item.href)
                            ? "bg-primary-500/10 text-primary-400 font-medium"
                            : "text-text-primary hover:bg-bg-hover"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                  <div className="my-1 border-t border-border" />
                  <button
                    onClick={handleLogout}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-xl w-full text-sm text-text-primary hover:bg-bg-hover hover:text-red-400 transition-all"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>تسجيل الخروج</span>
                  </button>
                </div>
              )}

              <button
                onClick={() => setDesktopMenuOpen(!desktopMenuOpen)}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl w-full transition-all hover:bg-bg-hover ${
                  desktopMenuOpen || isUserPage ? "bg-bg-hover" : ""
                }`}
              >
                <div className="w-9 h-9 rounded-full bg-primary-500/10 flex items-center justify-center shrink-0">
                  <User className="h-4 w-4 text-primary-400" />
                </div>
                <div className="min-w-0 text-right flex-1">
                  <p className="text-sm font-medium text-text-primary truncate">
                    {profile?.fullName || "طالب"}
                  </p>
                  <p className="text-[11px] text-text-muted">
                    {profile?.academicPath === "sciences" ? "علمي" : "أدبي"}
                  </p>
                </div>
                <ChevronUp
                  className={`h-4 w-4 text-text-muted transition-transform ${
                    desktopMenuOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
            </div>
          </aside>

          {/* ── Main content ── */}
          <main className="flex-1 min-w-0 overflow-y-auto order-1">
            {children}
          </main>
        </div>
      )}

      {/* ── Mobile Bottom Sheet ── */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-[60]">
          <div
            className="absolute inset-0"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="absolute bottom-14 left-3 right-3 bg-bg-card border border-border rounded-2xl p-4 shadow-xl shadow-black/10 animate-fade-up">
            {/* User info */}
            <div className="flex items-center gap-3 mb-3 pb-3 border-b border-border">
              <div className="w-10 h-10 rounded-full bg-primary-500/10 flex items-center justify-center shrink-0">
                <User className="h-4 w-4 text-primary-400" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-text-primary truncate">
                  {profile?.fullName || "طالب"}
                </p>
                <p className="text-xs text-text-muted">
                  {profile?.academicPath === "sciences" ? "🔬 علمي" : "📚 أدبي"}
                </p>
              </div>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-text-muted hover:bg-bg-hover transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Items */}
            <div className="space-y-0.5">
              {userItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all text-sm ${
                      isActive(item.href)
                        ? "bg-primary-500/10 text-primary-400 font-medium"
                        : "text-text-primary hover:bg-bg-hover"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
              <div className="my-1 border-t border-border" />
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleLogout();
                }}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl w-full text-sm text-text-primary hover:bg-bg-hover hover:text-red-400 transition-all"
              >
                <LogOut className="h-4 w-4" />
                <span>تسجيل الخروج</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Mobile Bottom Nav ── */}
      <nav className="md:hidden shrink-0 glass border-t border-border z-50">
        <div className="flex justify-around py-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center py-1.5 px-2 rounded-lg transition-colors ${
                  isActive(item.href)
                    ? "text-primary-400"
                    : "text-text-muted hover:text-text-secondary"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="text-[10px] mt-0.5 font-medium">
                  {item.label}
                </span>
              </Link>
            );
          })}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className={`flex flex-col items-center py-1.5 px-2 rounded-lg transition-colors ${
              mobileMenuOpen || isUserPage
                ? "text-primary-400"
                : "text-text-muted hover:text-text-secondary"
            }`}
          >
            <User className="h-5 w-5" />
            <span className="text-[10px] mt-0.5 font-medium">حسابي</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
