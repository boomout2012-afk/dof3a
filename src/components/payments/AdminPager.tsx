"use client";

import type { PaymentPage } from "@/lib/payments/types";
import { ActionButton } from "./ui";

export function AdminPager({ pagination, onPage, busy = false }: { pagination?: PaymentPage; onPage: (page: number) => void; busy?: boolean }) {
  if (!pagination) return null;
  const { page, pageSize, total, hasNext } = pagination;
  const start = total ? Math.min((page - 1) * pageSize + 1, total) : 0;
  return <nav aria-label="صفحات السجلات" aria-busy={busy} className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
    <p aria-live="polite" className="text-xs text-text-secondary">{busy ? "جارٍ تحميل السجلات…" : `${start}–${Math.min(page * pageSize, total)} من ${total} · صفحة ${page}`}</p>
    <div className="flex gap-2"><ActionButton secondary disabled={busy || page <= 1} onClick={() => onPage(page - 1)}>السابق</ActionButton><ActionButton secondary disabled={busy || !hasNext} onClick={() => onPage(page + 1)}>التالي</ActionButton></div>
  </nav>;
}
