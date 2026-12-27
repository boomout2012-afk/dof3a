"use client";

import { useState } from "react";
import { ChevronDown, BookOpen, FileText } from "lucide-react";
import MathMarkdown from "@/components/MathMarkdown";
import { sourceExcerpt } from "@/lib/rag/excerpt";

export interface Citation {
  chunkId: string;
  content: string;
  chapter?: string;
  pageNumber?: number;
  similarity?: number;
}

interface CitationCardProps {
  sources: Citation[];
}

export default function CitationCard({ sources }: CitationCardProps) {
  const [expanded, setExpanded] = useState(false);

  if (!sources || sources.length === 0) return null;

  return (
    <div className="mt-2">
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-2 text-xs text-accent-400 hover:text-accent-300 transition-colors group"
      >
        <BookOpen className="h-3.5 w-3.5" />
        <span>
          {sources.length === 1
            ? "مصدر واحد"
            : `${sources.length} مصادر`}
        </span>
        <ChevronDown
          className={`h-3 w-3 transition-transform duration-200 ${
            expanded ? "rotate-180" : ""
          }`}
        />
      </button>

      {expanded && (
        <div className="mt-2 space-y-2 animate-fade-in">
          {sources.map((source, i) => (
            <div
              key={source.chunkId || i}
              className="rounded-lg border border-border bg-bg-raised/50 p-3 text-xs"
            >
              <div className="flex items-start gap-2 mb-1.5">
                <FileText className="h-3.5 w-3.5 text-text-muted mt-0.5 shrink-0" />
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {source.chapter && (
                    <span className="text-text-secondary font-medium">
                      {source.chapter}
                    </span>
                  )}
                  {source.pageNumber != null && (
                    <span className="text-text-muted">
                      صفحة {source.pageNumber}
                    </span>
                  )}
                  {source.similarity != null && (
                    <span className="text-text-muted">
                      تطابق {Math.round(source.similarity * 100)}%
                    </span>
                  )}
                </div>
              </div>
              {source.content && (
                <div className="text-text-muted leading-relaxed line-clamp-3 pr-5">
                  <MathMarkdown content={sourceExcerpt(source.content)} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
