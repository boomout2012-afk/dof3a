"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  GraduationCap,
  MessageCircle,
  ClipboardList,
  BookOpen,
  LayoutDashboard,
  BarChart3,
  FileText,
  LogOut,
  Loader2,
} from "lucide-react";
import {
  UserProfileProvider,
  useProfile,
} from "@/contexts/UserProfileContext";
import { createClient } from "@/lib/supabase/client";

const navItems = [
  { href: "/dashboard", label: "الرئيسية", icon: LayoutDashboard },
  { href: "/chat", label: "اسأل", icon: MessageCircle },
  { href: "/quiz", label: "امتحان", icon: ClipboardList },
  { href: "/guides", label: "ملخصات", icon: BookOpen },
  { href: "/exams", label: "أوراق سابقة", icon: FileText },
  { href: "/progress", label: "تقدمي", icon: BarChart3 },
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
  const { loading } = useProfile();

  async function handleLogout() {
    const supabase = createClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error("[layout] signOut failed:", error.message);
    }
    router.push("/auth/login");
  }

  return (
    <div className="h-screen flex flex-col bg-bg overflow-hidden">
      {/* Header — fixed height, full width */}
      <header className="shrink-0 glass border-b border-border z-50">
        <div className="px-4 py-3 flex items-center justify-between">
          <Link href="/dashboard" className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-sand-500/10 flex items-center justify-center">
              <GraduationCap className="h-5 w-5 text-sand-400" />
            </div>
            <span className="text-xl font-display font-bold text-text-primary">
              دفعة
            </span>
          </Link>
          <button
            onClick={handleLogout}
            className="md:hidden p-2 rounded-lg text-text-muted hover:text-red-400 hover:bg-bg-hover transition-colors"
            aria-label="تسجيل الخروج"
          >
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      </header>

      {loading ? (
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-sand-400" />
        </div>
      ) : (
        <div className="flex-1 flex overflow-hidden">
          {/* Desktop Sidebar — fixed width, fills remaining height */}
          <aside className="hidden md:flex flex-col shrink-0 w-64 bg-bg-raised border-l border-border p-4 order-0">
            <nav className="space-y-1.5 mt-2">
              {navItems.map((item) => {
                const isActive =
                  pathname === item.href ||
                  (item.href !== "/dashboard" &&
                    pathname.startsWith(item.href));
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${
                      isActive
                        ? "bg-sand-500/10 text-sand-400 font-medium"
                        : "text-text-secondary hover:bg-bg-hover hover:text-text-primary"
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
            <div className="mt-auto pt-4 border-t border-border">
              <button
                onClick={handleLogout}
                className="flex items-center gap-3 px-4 py-3 rounded-xl w-full text-text-secondary hover:bg-bg-hover hover:text-red-400 transition-all"
              >
                <LogOut className="h-5 w-5" />
                <span>تسجيل الخروج</span>
              </button>
            </div>
          </aside>

          {/* Main content — fills remaining space, scrolls internally */}
          <main className="flex-1 min-w-0 overflow-y-auto order-1 pb-16 md:pb-0">
            {children}
          </main>
        </div>
      )}

      {/* Mobile Bottom Nav — fixed to bottom, hidden on md+ */}
      <nav className="md:hidden shrink-0 glass border-t border-border z-50">
        <div className="flex justify-around py-2">
          {navItems.map((item) => {
            const isActive =
              pathname === item.href ||
              (item.href !== "/dashboard" &&
                pathname.startsWith(item.href));
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center py-1.5 px-3 rounded-lg transition-colors ${
                  isActive
                    ? "text-sand-400"
                    : "text-text-muted hover:text-text-secondary"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="text-[10px] mt-1 font-medium">
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
