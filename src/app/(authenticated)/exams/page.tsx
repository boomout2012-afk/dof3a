"use client";

import PageHeading from "@/components/PageHeading";

import { useState, useEffect, useMemo } from "react";
import { useProfile } from "@/contexts/UserProfileContext";
import {
  FileText,
  Download,
  Calendar,
  Loader2,
  AlertTriangle,
} from "lucide-react";

interface ExamPaper {
  id: string;
  subject_id: string;
  year: number;
  title: string;
  file_url: string;
  solution_url: string | null;
  subjects: {
    name_ar: string;
    name_en: string;
    icon: string | null;
  } | null;
}

export default function ExamsPage() {
  const { subjects } = useProfile();
  const [papers, setPapers] = useState<ExamPaper[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSubject, setSelectedSubject] = useState("all");
  const [selectedYear, setSelectedYear] = useState<number | null>(null);

  // Derive filter pills from user's path-filtered subjects
  const subjectFilters = useMemo(
    () => [
      { id: "all", label: "الكل" },
      ...subjects.map((s) => ({ id: s.id, label: s.nameAr })),
    ],
    [subjects],
  );

  // Build a nameEn → subject id lookup for matching exam paper subjects
  const nameEnToId = useMemo(
    () => Object.fromEntries(subjects.map((s) => [s.nameEn, s.id])),
    [subjects],
  );

  useEffect(() => {
    async function fetchPapers() {
      try {
        setLoading(true);
        setError(null);
        const res = await fetch("/api/exams");
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = await res.json();
        // Filter to only show papers for subjects in the student's academic path
        const allPapers: ExamPaper[] = data.papers ?? [];
        const pathPapers = allPapers.filter(
          (p) => p.subjects?.name_en && nameEnToId[p.subjects.name_en],
        );
        setPapers(pathPapers);
      } catch (err) {
        console.error("[exams] Failed to fetch exam papers:", err);
        setError("فشل تحميل أوراق الامتحانات. حاول مرة أخرى.");
      } finally {
        setLoading(false);
      }
    }
    fetchPapers();
  }, [nameEnToId]);

  const years = Array.from(new Set(papers.map((p) => p.year))).sort(
    (a, b) => b - a,
  );

  const filtered = papers.filter((p) => {
    if (selectedSubject !== "all") {
      const filterId = nameEnToId[p.subjects?.name_en ?? ""] ?? "";
      if (filterId !== selectedSubject) return false;
    }
    if (selectedYear && p.year !== selectedYear) return false;
    return true;
  });

  const grouped = years
    .map((year) => ({
      year,
      papers: filtered.filter((p) => p.year === year),
    }))
    .filter((g) => g.papers.length > 0);

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full">
      {/* Page title */}
      <PageHeading
        eyebrow="من قلب الشهادة"
        title="أوراق سابقة. خبرة جديدة."
        description="تصفّح امتحانات السنوات السابقة، وتعرّف على شكل الأسئلة."
        tone="yellow"
      />

      {/* Loading state */}
      {loading && (
        <div className="flex flex-col items-center justify-center py-20 text-text-muted">
          <Loader2 className="h-8 w-8 animate-spin text-primary-400 mb-3" />
          <p>جارِ تحميل الامتحانات...</p>
        </div>
      )}

      {/* Error state */}
      {error && !loading && (
        <div className="flex flex-col items-center justify-center py-20 text-text-muted">
          <AlertTriangle className="h-8 w-8 text-red-400 mb-3" />
          <p className="text-red-400">{error}</p>
          <button
            onClick={() => window.location.reload()}
            className="mt-4 px-4 py-2 rounded-lg border border-border text-text-secondary hover:border-primary-500/40 transition-all text-sm"
          >
            إعادة المحاولة
          </button>
        </div>
      )}

      {/* Content */}
      {!loading && !error && (
        <>
          <p className="text-text-muted mb-4">
            {papers.length} ورقة امتحان من {years.length} سنوات — حمّل وحل
            للتدريب
          </p>

          {/* Subject Filter */}
          <div className="flex flex-wrap gap-2 pb-4 mb-4">
            {subjectFilters.map((f) => (
              <button
                key={f.id}
                onClick={() => setSelectedSubject(f.id)}
                className={`px-3 py-1.5 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-all ${
                  selectedSubject === f.id
                    ? "btn-gradient"
                    : "border border-border text-text-secondary hover:border-primary-500/40"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Year Filter */}
          <div className="flex gap-2 mb-6">
            <button
              onClick={() => setSelectedYear(null)}
              className={`px-3 py-1.5 rounded-lg text-sm transition-all ${
                !selectedYear
                  ? "bg-text-primary text-bg"
                  : "border border-border text-text-muted hover:border-border-light"
              }`}
            >
              كل السنوات
            </button>
            {years.map((y) => (
              <button
                key={y}
                onClick={() => setSelectedYear(y)}
                className={`px-3 py-1.5 rounded-lg text-sm transition-all ${
                  selectedYear === y
                    ? "bg-text-primary text-bg"
                    : "border border-border text-text-muted hover:border-border-light"
                }`}
              >
                {y}
              </button>
            ))}
          </div>

          {/* Exam Papers grouped by year */}
          {grouped.length === 0 ? (
            <div className="text-center py-12 text-text-muted">
              لا توجد امتحانات تطابق الفلتر
            </div>
          ) : (
            grouped.map((group) => (
              <div key={group.year} className="mb-8">
                <h2 className="font-display font-bold text-lg text-text-primary mb-3 flex items-center gap-2">
                  <Calendar className="h-5 w-5 text-primary-400" />
                  امتحانات {group.year}
                </h2>
                <div className="space-y-2">
                  {group.papers.map((paper) => (
                    <a
                      key={paper.id}
                      href={paper.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="glass rounded-xl p-4 hover:bg-bg-hover transition-all flex items-center justify-between group block"
                    >
                      <div>
                        <h3 className="font-medium text-text-primary">
                          {paper.title}
                        </h3>
                        <p className="text-xs text-text-muted mt-1">
                          {paper.year} — الشهادة السودانية
                        </p>
                      </div>
                      <Download className="h-5 w-5 text-text-muted group-hover:text-primary-400 transition-colors" />
                    </a>
                  ))}
                </div>
              </div>
            ))
          )}
        </>
      )}
    </div>
  );
}
