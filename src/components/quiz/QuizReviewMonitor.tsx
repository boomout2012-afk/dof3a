"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";

/** Mounted above individual pages so accepted reviews resume across navigation. */
export default function QuizReviewMonitor() {
  const [pending, setPending] = useState(0);
  useEffect(() => {
    let stopped = false;
    let running = false;
    let timer: ReturnType<typeof setTimeout>;
    let lastPending = "";
    const controller = new AbortController();
    async function check() {
      if (stopped || running) return;
      clearTimeout(timer);
      running = true;
      let nextDelay = 60000;
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
        const response = await fetch("/api/quiz/history?pending=true", { cache: "no-store", signal });
        if (!response.ok) throw new Error("Review status unavailable");
        const { quizzes } = await response.json() as { quizzes: { id: string }[] };
        if (stopped) return;
        setPending(quizzes.length);
        const snapshot = quizzes.map(quiz => quiz.id).join(",");
        if (snapshot !== lastPending) window.dispatchEvent(new Event("quiz-review-updated"));
        lastPending = snapshot;
        if (quizzes.length) {
          nextDelay = 10000;
          // POST resumes only the authenticated owner's saved answers. The DB
          // lease prevents duplicate workers across tabs or the active exam page.
          await Promise.allSettled(quizzes.slice(0, 2).map(quiz => fetch("/api/quiz/submit", {
            method: "POST", headers: { "Content-Type": "application/json", Prefer: "respond-async" },
            body: JSON.stringify({ quizId: quiz.id }), signal,
          })));
          if (!stopped) window.dispatchEvent(new Event("quiz-review-updated"));
        }
      } catch {
        nextDelay = 15000;
      } finally {
        running = false;
        if (!stopped) timer = setTimeout(check, nextDelay);
      }
    }
    const wake = () => { void check(); };
    const visible = () => { if (document.visibilityState === "visible") wake(); };
    void check();
    window.addEventListener("quiz-submitted", wake);
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", visible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      controller.abort();
      window.removeEventListener("quiz-submitted", wake);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);

  if (!pending) return null;
  return <Link href="/quiz?tab=history" aria-live="polite" className="flex items-center gap-2 rounded-xl border border-border bg-bg-card px-4 py-3 mx-4 mt-3 text-sm text-text-secondary">
    <Loader2 size={17} className="animate-spin text-primary-400 shrink-0" />
    <span>إجاباتك محفوظة · {pending === 1 ? "امتحانك قيد التصحيح" : `${pending} امتحانات قيد التصحيح`} · تابع من السجل</span>
  </Link>;
}
