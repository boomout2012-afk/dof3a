import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import Brand from "@/components/Brand";
import ThemeToggle from "@/components/ThemeToggle";
import StudyArtwork from "@/components/StudyArtwork";

export default function AuthShell({
  children,
  title,
  description,
}: {
  children: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="auth-shell">
      <header className="auth-topbar">
        <Brand />
        <ThemeToggle />
      </header>
      <main className="auth-grid">
        <section className="auth-form-panel">
          <Link
            className="inline-flex items-center gap-2 text-sm text-text-secondary mb-8"
            href="/"
          >
            <ArrowRight size={16} />
            العودة للرئيسية
          </Link>
          <span className="eyebrow">مكانك للمذاكرة</span>
          <h1>{title}</h1>
          <p className="text-text-secondary mt-3 mb-8 leading-relaxed">
            {description}
          </p>
          {children}
        </section>
        <aside className="auth-story">
          <span className="eyebrow">من أول سؤال لآخر مراجعة</span>
          <h2>
            طريق الشهادة،
            <br />
            أحلى لما نفهم سوا.
          </h2>
          <StudyArtwork compact />
          <p>شرح مبسّط، امتحانات تجريبية، وملخصات تجمع ليك المهم.</p>
        </aside>
      </main>
      <footer className="auth-footer">
        دفعة — معاك في كل خطوة <Link href="/privacy">سياسة الخصوصية</Link> · <Link href="/terms">الشروط</Link>
      </footer>
    </div>
  );
}
