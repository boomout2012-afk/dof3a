import Link from "next/link";
import type { ReactNode } from "react";
import Brand from "@/components/Brand";
import PageHeading from "@/components/PageHeading";

export const LEGAL_CONTACT_EMAIL = "contact@quadagents.ai";
export const LEGAL_UPDATED = "21 ديسمبر 2026";

export function LegalPage({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-bg px-4 py-12" dir="rtl" lang="ar">
      <div className="max-w-2xl mx-auto">
        <div className="mb-8">
          <Brand />
        </div>
        <Link
          href="/"
          className="text-text-secondary hover:text-primary-400 transition-colors mb-8 inline-block"
        >
          ← الرئيسية
        </Link>

        <PageHeading eyebrow={eyebrow} title={title} description={description} tone="blue" />

        <div className="space-y-8 text-text-secondary leading-8">
          {children}
          <nav aria-label="صفحات قانونية" className="flex flex-wrap gap-4 pt-4 border-t border-border text-sm">
            <Link href="/privacy" className="hover:text-primary-400">سياسة الخصوصية</Link>
            <Link href="/terms" className="hover:text-primary-400">الشروط والأحكام</Link>
            <Link href="/terms#refund" className="hover:text-primary-400">قاعدة الاسترداد</Link>
          </nav>
          <p className="text-sm text-text-secondary/70">
            آخر تحديث: {LEGAL_UPDATED} · دفعة خدمة تقدمها شركة Quad
          </p>
        </div>
      </div>
    </div>
  );
}

export function LegalSection({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-8">
      <h2 className="text-xl font-display font-semibold text-text-primary mb-3">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

export function LegalList({ children }: { children: ReactNode }) {
  return <ul className="list-disc ps-5 space-y-1.5">{children}</ul>;
}

export function ContactEmail() {
  return (
    <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} dir="ltr" className="text-primary-400 underline underline-offset-4">
      {LEGAL_CONTACT_EMAIL}
    </a>
  );
}
