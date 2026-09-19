"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { MessageCircle, ClipboardList, BookOpen } from "lucide-react";
import type { UsageFeature, UsageSummary } from "@/lib/usage";

interface UsageCreditsProps {
  filter?: UsageFeature;
}

const FEATURE_META: Record<
  UsageFeature,
  { icon: typeof MessageCircle; nameAr: string }
> = {
  chat: { icon: MessageCircle, nameAr: "محادثات" },
  quiz: { icon: ClipboardList, nameAr: "اختبارات" },
  guide: { icon: BookOpen, nameAr: "ملخصات" },
};

export default function UsageCredits({ filter }: UsageCreditsProps) {
  const [usage, setUsage] = useState<UsageSummary[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function fetchUsage() {
      try {
        const res = await fetch("/api/usage");
        if (!res.ok) throw new Error("fetch failed");
        const data: { usage: UsageSummary[] } = await res.json();
        if (!cancelled) {
          setUsage(data.usage);
          setError(false);
        }
      } catch {
        if (!cancelled) setError(true);
      }
    }

    fetchUsage();
    window.addEventListener("usage-updated", fetchUsage);
    return () => {
      cancelled = true;
      window.removeEventListener("usage-updated", fetchUsage);
    };
  }, []);
  if (error)
    return (
      <p role="status" className="text-xs text-text-muted">
        تعذّر تحميل الرصيد المتبقي حالياً.
      </p>
    );

  // Loading state
  if (!usage) {
    return (
      <div className="flex gap-3">
        {(filter
          ? [filter]
          : (["chat", "quiz", "guide"] as UsageFeature[])
        ).map((f) => (
          <div
            key={f}
            className="h-10 flex-1 rounded-xl bg-bg-raised animate-pulse"
          />
        ))}
      </div>
    );
  }

  const items = filter ? usage.filter((u) => u.feature === filter) : usage;

  if (items.length > 0 && items.every(item => item.unlimited)) {
    return <p role="status" className="rounded-xl border border-border bg-bg-card px-3 py-2 text-sm text-text-secondary">
      <span className="font-bold text-primary-400">معاينة الطالب · استخدام غير محدود</span>
      <span className="block mt-1 text-xs">المحادثات والامتحانات والملخصات متاحة لحساب الإدارة بدون حد يومي.</span>
    </p>;
  }

  // Filtered single-feature display (for chat/quiz/guides pages)
  if (filter && items.length > 0) {
    const item = items[0];
    const percent =
      item.dailyLimit > 0 ? (item.remaining / item.dailyLimit) * 100 : 0;
    const isExhausted = item.remaining === 0;

    return (
      <div className="flex items-center gap-3 px-3 py-2 rounded-xl bg-bg-card border border-border">
        <span className="text-xs text-text-secondary whitespace-nowrap">
          المتبقي: {item.remaining}/{item.dailyLimit}
        </span>
        <div className="flex-1 h-1.5 rounded-full bg-bg-raised overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              isExhausted ? "bg-red-500" : "bg-sand-400"
            }`}
            style={{ width: `${percent}%` }}
          />
        </div>
        {isExhausted && (
          <Link
            href="/billing"
            className="shrink-0 rounded-lg text-xs text-primary-400 underline focus-visible:ring-2 focus-visible:ring-primary-500"
          >
            دفعة مميز
          </Link>
        )}
      </div>
    );
  }

  // Dashboard display: all three features in a row
  return (
    <div className="flex flex-col sm:flex-row gap-3">
      {items.map((item) => {
        const meta = FEATURE_META[item.feature];
        const Icon = meta.icon;
        const percent =
          item.dailyLimit > 0 ? (item.remaining / item.dailyLimit) * 100 : 0;
        const isExhausted = item.remaining === 0;

        return (
          <div
            key={item.feature}
            className="flex-1 flex items-center gap-3 px-3 py-2.5 rounded-xl bg-bg-card border border-border"
          >
            <Icon className="h-4 w-4 text-text-secondary shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-text-secondary">
                  {meta.nameAr}
                </span>
                <span className="text-xs text-text-primary font-medium">
                  {item.remaining}/{item.dailyLimit}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-bg-raised overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    isExhausted ? "bg-red-500" : "bg-sand-400"
                  }`}
                  style={{ width: `${percent}%` }}
                />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
