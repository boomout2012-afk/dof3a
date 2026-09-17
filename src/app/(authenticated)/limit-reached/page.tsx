"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Clock, Sparkles } from "lucide-react";
import type { UsageFeature } from "@/lib/usage";

const FEATURE_TEXT: Record<UsageFeature | "generic", string> = {
  chat: "استخدمت كل محادثاتك اليومية",
  quiz: "استخدمت كل اختباراتك اليومية",
  guide: "استخدمت كل ملخصاتك اليومية",
  generic: "استخدمت كل رصيدك اليومي",
};

const VALID_FEATURES = new Set<string>(["chat", "quiz", "guide"]);

function LimitReachedContent() {
  const searchParams = useSearchParams();
  const featureParam = searchParams.get("feature") ?? "";
  const feature = VALID_FEATURES.has(featureParam)
    ? (featureParam as UsageFeature)
    : null;
  const subtext = feature ? FEATURE_TEXT[feature] : FEATURE_TEXT.generic;

  return (
    <div className="flex items-center justify-center min-h-[60vh] p-4">
      <div className="max-w-md w-full text-center opacity-0 animate-fade-up">
        {/* Card */}
        <div className="bg-bg-card border border-border rounded-2xl p-8 sm:p-10">
          {/* Icon */}
          <div className="w-20 h-20 rounded-full bg-sand-400/10 flex items-center justify-center mx-auto mb-6 animate-float">
            <Clock className="h-10 w-10 text-sand-400" />
          </div>

          {/* Heading */}
          <h1 className="text-xl sm:text-2xl font-display font-bold text-text-primary mb-3">
            وصلت الحد اليومي
          </h1>

          {/* Feature-specific subtext */}
          <p className="text-text-secondary text-sm sm:text-base mb-4">
            {subtext}
          </p>

          {/* Reset time */}
          <p className="text-text-secondary text-sm mb-4">
            يتجدد رصيدك عند منتصف الليل بتوقيت السودان
          </p>

          {/* Encouraging message */}
          <div className="flex items-center justify-center gap-2 text-text-secondary text-sm mb-6">
            <Sparkles className="h-4 w-4 text-sand-400 shrink-0" />
            <span>عُد غداً وواصل مذاكرتك!</span>
          </div>

          {/* Back button */}
          <Link
            href="/billing"
            className="inline-block w-full py-3 mb-3 btn-gradient rounded-xl font-display font-bold text-center"
          >
            اعرف خطط دفعة مميز
          </Link>
          <Link
            href="/dashboard"
            className="inline-block w-full py-3 btn-gradient rounded-xl font-display font-bold transition-all text-center"
          >
            العودة للرئيسية
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function LimitReachedPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-sand-400 border-t-transparent" />
        </div>
      }
    >
      <LimitReachedContent />
    </Suspense>
  );
}
