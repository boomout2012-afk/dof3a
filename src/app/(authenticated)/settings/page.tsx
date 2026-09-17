"use client";

import PageHeading from "@/components/PageHeading";

import { useState } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { useProfile } from "@/contexts/UserProfileContext";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import {
  Settings,
  User,
  Palette,
  BookOpen,
  Globe,
  LogOut,
  Sun,
  Moon,
  Monitor,
  Check,
  Loader2,
  ChevronLeft,
} from "lucide-react";

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { profile, subjects } = useProfile();
  const router = useRouter();
  const supabase = createClient();

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function handleLogout() {
    await supabase.auth.signOut();
    router.push("/auth/login");
  }

  function handleThemeChange(newTheme: string) {
    setTheme(newTheme);
    showSaved();
  }

  function showSaved() {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div className="p-4 sm:p-6 max-w-2xl mx-auto w-full">
      {/* Page title */}
      <PageHeading
        eyebrow="على طريقتك"
        title="مساحتك، باختياراتك."
        description="عدّل بياناتك ومظهرك وموادك عشان دفعة يناسبك أكتر."
        tone="blue"
      />

      {/* Save indicator */}
      {saved && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-success/10 border border-success/30 text-success px-4 py-2 rounded-xl text-sm font-medium flex items-center gap-2 animate-fade-up">
          <Check className="h-4 w-4" />
          تم الحفظ
        </div>
      )}

      <div className="space-y-6">
        <Link href="/billing" className="flex items-center justify-between gap-3 rounded-2xl border border-primary-500/20 bg-primary-500/5 p-4 text-sm text-text-primary hover:bg-primary-500/10 focus-visible:ring-2 focus-visible:ring-primary-500">
          <span><span className="block font-medium">الاشتراك والمدفوعات</span><span className="mt-1 block text-xs leading-6 text-text-secondary">دفعة مميز، إيصالاتك، وحالة اشتراكك</span></span>
          <ChevronLeft aria-hidden="true" className="h-5 w-5 shrink-0 text-primary-400" />
        </Link>
        {/* Profile Section */}
        <SettingsSection
          icon={<User className="h-5 w-5 text-primary-400" />}
          title="الملف الشخصي"
          delay="stagger-1"
        >
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-1.5">
                الاسم
              </label>
              <p className="px-4 py-3 rounded-xl bg-bg-raised border border-border text-text-primary">
                {profile?.fullName || "—"}
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-1.5">
                المسار الدراسي
              </label>
              <p className="px-4 py-3 rounded-xl bg-bg-raised border border-border text-text-primary">
                {profile?.academicPath === "sciences" ? "🔬 علمي" : "📚 أدبي"}
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-1.5">
                المواد المختارة
              </label>
              <div className="flex flex-wrap gap-2">
                {subjects.map((s) => (
                  <span
                    key={s.id}
                    className="px-3 py-1.5 rounded-lg bg-primary-500/10 text-primary-400 text-sm font-medium"
                  >
                    {s.icon} {s.nameAr}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </SettingsSection>

        {/* Appearance Section */}
        <SettingsSection
          icon={<Palette className="h-5 w-5 text-accent-400" />}
          title="المظهر"
          delay="stagger-2"
        >
          <div className="grid grid-cols-3 gap-3">
            <ThemeOption
              icon={<Sun className="h-5 w-5" />}
              label="فاتح"
              active={theme === "light"}
              onClick={() => handleThemeChange("light")}
            />
            <ThemeOption
              icon={<Moon className="h-5 w-5" />}
              label="داكن"
              active={theme === "dark"}
              onClick={() => handleThemeChange("dark")}
            />
            <ThemeOption
              icon={<Monitor className="h-5 w-5" />}
              label="تلقائي"
              active={theme === "system"}
              onClick={() => handleThemeChange("system")}
            />
          </div>
        </SettingsSection>

        {/* Study Preferences */}
        <SettingsSection
          icon={<BookOpen className="h-5 w-5 text-primary-300" />}
          title="تفضيلات الدراسة"
          delay="stagger-3"
        >
          <div className="space-y-3">
            <button
              onClick={() => router.push("/onboarding?edit=true")}
              className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-bg-raised border border-border hover:border-primary-500/30 transition-all group"
            >
              <span className="text-text-primary text-sm">
                تغيير المسار والمواد
              </span>
              <ChevronLeft className="h-4 w-4 text-text-muted group-hover:text-primary-400 transition-colors" />
            </button>
          </div>
        </SettingsSection>

        {/* Language */}
        <SettingsSection
          icon={<Globe className="h-5 w-5 text-accent-500" />}
          title="اللغة"
          delay="stagger-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <button className="px-4 py-3 rounded-xl border-2 border-primary-500 bg-primary-500/5 text-primary-400 font-medium text-sm flex items-center justify-center gap-2">
              <Check className="h-4 w-4" />
              العربية
            </button>
            <button
              disabled
              className="px-4 py-3 rounded-xl border-2 border-border text-text-muted text-sm opacity-50 cursor-not-allowed"
            >
              English (قريباً)
            </button>
          </div>
        </SettingsSection>

        {/* Danger Zone */}
        <div className="pt-4 border-t border-border opacity-0 animate-fade-up stagger-5">
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-red-500/20 text-red-400 hover:bg-red-500/5 font-medium transition-all"
          >
            <LogOut className="h-5 w-5" />
            تسجيل الخروج
          </button>
        </div>
      </div>
    </div>
  );
}

function SettingsSection({
  icon,
  title,
  delay,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  delay: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`glass rounded-2xl p-6 opacity-0 animate-fade-up ${delay}`}>
      <h2 className="font-display font-bold text-text-primary flex items-center gap-2 mb-4">
        {icon}
        {title}
      </h2>
      {children}
    </div>
  );
}

function ThemeOption({
  icon,
  label,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all ${
        active
          ? "border-primary-500 bg-primary-500/5 text-primary-400"
          : "border-border bg-bg-card text-text-secondary hover:border-border-light"
      }`}
    >
      {icon}
      <span className="text-sm font-medium">{label}</span>
      {active && <Check className="h-4 w-4" />}
    </button>
  );
}
