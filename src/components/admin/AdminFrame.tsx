"use client";
import { useState, createContext, useContext, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Receipt,
  Landmark,
  Settings,
  ClipboardList,
  CreditCard,
  ExternalLink,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import ThemeToggle from "@/components/ThemeToggle";
import LogoMark from "@/components/LogoMark";
import { createClient } from "@/lib/supabase/client";
import {
  canAccess,
  roleNames,
  type AdminRole,
  type AdminArea,
} from "@/lib/admin/permissions";
const Identity = createContext({
  role: "payments" as AdminRole,
  email: "",
  name: "",
});
export const useAdminIdentity = () => useContext(Identity);
const links: {
  href: string;
  label: string;
  icon: typeof Users;
  area: AdminArea;
}[] = [
  {
    href: "/admin",
    label: "نظرة عامة",
    icon: LayoutDashboard,
    area: "overview",
  },
  {
    href: "/admin/students",
    label: "الطلاب والاشتراكات",
    icon: Users,
    area: "students",
  },
  {
    href: "/admin/payments?section=orders",
    label: "طلبات الدفع",
    icon: Receipt,
    area: "payments",
  },
  {
    href: "/admin/payments?section=statements",
    label: "الكشوف والمطابقة",
    icon: ClipboardList,
    area: "payments",
  },
  {
    href: "/admin/plans",
    label: "الخطط والأسعار",
    icon: CreditCard,
    area: "payments",
  },
  {
    href: "/admin/payments?section=audit",
    label: "سجل المدفوعات",
    icon: ClipboardList,
    area: "payments",
  },
  {
    href: "/admin/banks",
    label: "الحسابات البنكية",
    icon: Landmark,
    area: "payments",
  },
  {
    href: "/admin/audit",
    label: "سجل الإدارة",
    icon: ClipboardList,
    area: "audit",
  },
  { href: "/admin/account", label: "حسابي", icon: Settings, area: "account" },
];
export function AdminFrame({
  children,
  role,
  email,
  name,
}: {
  children: ReactNode;
  role: AdminRole;
  email: string;
  name: string;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function signOut() {
    setBusy(true);
    const result = await createClient().auth.signOut({ scope: "local" });
    if (result.error) {
      setError("تعذّر تسجيل الخروج. حاول مجدداً.");
      setBusy(false);
      return;
    }
    router.replace("/auth/login?next=/admin");
    router.refresh();
  }
  const active = (href: string) =>
    href.includes("?")
      ? pathname === "/admin/payments" &&
        (params.get("section") || "orders") === href.split("=")[1]
      : pathname === href;
  return (
    <Identity.Provider value={{ role, email, name }}>
      <div className="admin-layout" dir="rtl">
        <a
          href="#admin-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:right-2 focus:z-50 focus:bg-bg-card focus:p-3"
        >
          انتقل إلى المحتوى
        </a>
        <aside className={`admin-sidebar ${open ? "is-open" : ""}`}>
          <Link
            href="/admin"
            className="flex items-center gap-3 mb-8"
            onClick={() => setOpen(false)}
          >
            <LogoMark size={44} className="rounded-xl" />
            <span>
              <strong className="block text-xl font-display">دفعة</strong>
              <span className="text-xs text-text-secondary">مساحة الإدارة</span>
            </span>
          </Link>
          <p className="eyebrow mb-3">إدارة يومك</p>
          <nav aria-label="أقسام الإدارة" className="admin-nav">
            {links
              .filter((l) => canAccess(role, l.area))
              .map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  aria-current={active(l.href) ? "page" : undefined}
                  onClick={() => setOpen(false)}
                >
                  <l.icon size={18} />
                  {l.label}
                </Link>
              ))}
          </nav>
          <div className="mt-auto border-t border-border pt-5">
            <p className="font-bold text-sm truncate">{name || email}</p>
            <span className="admin-role">{roleNames[role]}</span>
            <p className="text-xs text-text-muted mt-3 leading-6">
              مساحة لإدارة دفعة ومتابعة ما يحتاج انتباهك.
            </p>
          </div>
        </aside>
        {open && (
          <button
            className="admin-scrim"
            aria-label="إغلاق القائمة"
            onClick={() => setOpen(false)}
          />
        )}
        <div className="admin-body">
          <header className="admin-topbar">
            <div className="flex items-center gap-3">
              <button
                className="admin-menu-button"
                aria-label="قائمة الإدارة"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
              >
                {open ? <X /> : <Menu />}
              </button>
              <span className="text-sm font-bold">
                أهلاً، {name || "مسؤول دفعة"}
              </span>
              <span className="admin-role">{roleNames[role]}</span>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/dashboard?preview=student"
                className="admin-preview-link"
              >
                <ExternalLink size={16} />
                معاينة الطالب
              </Link>
              <ThemeToggle />
              <button
                onClick={() => void signOut()}
                disabled={busy}
                aria-label="تسجيل الخروج"
                className="p-3 rounded-xl hover:bg-bg-hover"
              >
                <LogOut size={18} />
              </button>
            </div>
          </header>
          {error && (
            <p role="alert" className="p-4 text-error">
              {error}
            </p>
          )}
          <main id="admin-content" tabIndex={-1} className="admin-main">
            {children}
          </main>
        </div>
      </div>
    </Identity.Provider>
  );
}
