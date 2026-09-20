"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  MessageCircle,
  ClipboardList,
  BookOpen,
  LayoutDashboard,
  FileText,
  LogOut,
  Loader2,
  Settings,
  BarChart3,
  Lightbulb,
  ChevronDown,
  CreditCard,
} from "lucide-react";
import { useProfile } from "@/contexts/UserProfileContext";
import { createClient } from "@/lib/supabase/client";
import { clearStudentPreviewPreference, clearStudentPreviewPreferences } from "@/lib/profile/student-preview";
import ThemeToggle from "@/components/ThemeToggle";
import Brand from "@/components/Brand";
import { SubscriptionProvider } from "@/components/payments/SubscriptionPromotion";

// These fixed routes render client page shells. Prefetching their RSC payloads
// avoids a server wait on each click; page data still loads from live APIs.
const navItems = [
  { href: "/dashboard", label: "مساحتي", icon: LayoutDashboard },
  { href: "/chat", label: "اسأل دفعة", icon: MessageCircle },
  { href: "/quiz", label: "امتحانات", icon: ClipboardList },
  { href: "/guides", label: "ملخصاتي", icon: BookOpen },
  { href: "/exams", label: "أوراق سابقة", icon: FileText },
];
const personalItems = [
  { href: "/billing", label: "الاشتراك والمدفوعات", icon: CreditCard },
  { href: "/progress", label: "رحلة تقدّمي", icon: BarChart3 },
  { href: "/settings", label: "الإعدادات", icon: Settings },
];

export default function StudyLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { loading, profile, isAdminPreview } = useProfile();
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);
  useEffect(() => {
    function close(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node))
        setMenuOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
      }
    }
    if (menuOpen) {
      document.addEventListener("mousedown", close);
      document.addEventListener("keydown", escape);
    }
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [menuOpen]);
  async function logout() {
    setLogoutError(false);
    const { error } = await createClient().auth.signOut();
    if (error) {
      setLogoutError(true);
      return;
    }
    clearStudentPreviewPreferences();
    // End the document at the authentication boundary so the previous account's
    // server-rendered profile cannot remain in the client Router Cache.
    window.location.replace("/auth/login");
  }
  const active = (href: string) =>
    pathname === href || pathname.startsWith(href + "/");
  const name = profile?.fullName || "طالب";
  return (
    <SubscriptionProvider><div className="app-shell">
      <a
        href="#study-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:right-2 focus:z-[100] focus:bg-bg-card focus:p-4"
      >
        انتقل إلى المحتوى
      </a>
      <header className="app-topbar">
        {isAdminPreview && <Link href="/admin" onClick={() => profile && clearStudentPreviewPreference(profile.id)} className="text-sm font-bold text-primary-400">معاينة الطالب · العودة للإدارة</Link>}
        <div className="flex items-center gap-3">
          <Brand href="/dashboard" />
          <span className="app-topbar-caption">مساحة صغيرة، لطموح كبير.</span>
        </div>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <div ref={menuRef} className="relative">
            <button
              onClick={() => setMenuOpen(!menuOpen)}
              aria-expanded={menuOpen}
              aria-controls="account-menu"
              aria-label="قائمة حسابي"
              className="flex items-center gap-2 p-1 rounded-xl"
            >
              <span className="profile-avatar">{name.charAt(0)}</span>
              <ChevronDown size={14} />
            </button>
            {menuOpen && (
              <div
                id="account-menu"
                className="absolute left-0 top-full mt-3 w-56 bg-bg-card border border-border rounded-2xl p-3 shadow-lg z-[60]"
              >
                <p className="px-3 py-2 font-bold text-sm truncate">{name}</p>
                {personalItems.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={true}
                    className="flex items-center gap-3 p-3 rounded-xl text-sm hover:bg-bg-hover"
                  >
                    <item.icon size={17} />
                    {item.label}
                  </Link>
                ))}
                <button
                  onClick={logout}
                  className="flex items-center gap-3 p-3 rounded-xl w-full text-sm text-error hover:bg-bg-hover"
                >
                  <LogOut size={17} />
                  تسجيل الخروج
                </button>
                {logoutError && (
                  <p role="alert" className="text-xs text-error px-3">
                    تعذّر تسجيل الخروج. حاول تاني.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </header>
      <div className="app-body">
        <aside className="study-sidebar">
          <p className="sidebar-label">يلا نذاكر</p>
          <nav aria-label="أدوات المذاكرة" className="study-nav">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                aria-current={active(item.href) ? "page" : undefined}
              >
                <item.icon size={19} strokeWidth={1.7} />
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="border-t border-border mt-6 pt-6">
            <p className="sidebar-label">على راحتك، خطوة بخطوة</p>
            <nav aria-label="الحساب والتقدم" className="study-nav">
              {personalItems.filter(item => item.href !== "/billing").map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  aria-current={active(item.href) ? "page" : undefined}
                >
                  <item.icon size={19} strokeWidth={1.7} />
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="sidebar-note">
            <Lightbulb size={23} />
            <p>كل معلومة بتفهمها اليوم، بتسهّل عليك خطوة بكرة.</p>
          </div>
          <div className="sidebar-profile">
            <div className="flex gap-3 items-center px-2">
              <span className="profile-avatar">{name.charAt(0)}</span>
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">{name}</p>
                <p className="text-xs text-text-muted mt-1">
                  {profile?.academicPath === "sciences"
                    ? "المسار العلمي"
                    : profile?.academicPath === "arts"
                      ? "المسار الأدبي"
                      : "رحلتك مع دفعة"}
                </p>
              </div>
            </div>
          </div>
        </aside>
        <main id="study-content" className="study-main" tabIndex={-1}>
          {loading ? (
            <div
              className="h-full flex items-center justify-center"
              role="status"
            >
              <Loader2 className="animate-spin text-primary-400" />
              <span className="sr-only">جارِ تجهيز مساحة المذاكرة</span>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
      <nav className="mobile-study-nav" aria-label="التنقل للمذاكرة">
        {navItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            prefetch={true}
            aria-current={active(item.href) ? "page" : undefined}
          >
            <item.icon size={21} strokeWidth={1.7} />
            <span>{item.label}</span>
          </Link>
        ))}
      </nav>
    </div></SubscriptionProvider>
  );
}
