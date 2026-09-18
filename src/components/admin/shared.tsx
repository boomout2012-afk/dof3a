"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useAdminInitialData } from "./InitialData";
import PageHeading from "@/components/PageHeading";
import { ActionButton, Notice, PaymentLoading } from "@/components/payments/ui";
export async function adminRequest<T>(
  path: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch("/api/admin/workspace/" + path, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "تعذّر إكمال الطلب.");
  return data;
}
export function useAdminData<T>(path: string) {
  const initialData = useAdminInitialData<T>(path);
  const initialPath = useRef(initialData === undefined ? null : path);
  const [data, setData] = useState<T | null>(initialData ?? null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(initialData === undefined);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    if (initialPath.current === path && version === 0) return;
    initialPath.current = null;
    let cancelled = false;
    setLoading(true);
    setError("");
    adminRequest<T>(path)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e.message);
          setData(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [path, version]);
  return { data, error, loading, refresh };
}
export function AdminPage({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="admin-page">
      <PageHeading
        eyebrow="دفعة / الإدارة"
        title={title}
        description={description}
        tone="mint"
      />
      {children}
    </div>
  );
}
export function LoadState({
  loading,
  error,
  retry,
}: {
  loading: boolean;
  error: string;
  retry: () => void;
}) {
  return loading ? (
    <PaymentLoading />
  ) : error ? (
    <div className="space-y-3">
      <Notice error>{error}</Notice>
      <ActionButton secondary onClick={retry}>
        إعادة المحاولة
      </ActionButton>
    </div>
  ) : null;
}
export function Pager({
  page,
  total,
  onChange,
}: {
  page: number;
  total: number;
  onChange: (page: number) => void;
}) {
  return (
    <div className="flex flex-wrap justify-between gap-4 items-center pt-5">
      <span className="text-xs text-text-secondary">
        {total} نتيجة · صفحة {page}
      </span>
      <div className="flex gap-2">
        <ActionButton
          secondary
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
        >
          السابق
        </ActionButton>
        <ActionButton
          secondary
          disabled={page * 25 >= total}
          onClick={() => onChange(page + 1)}
        >
          التالي
        </ActionButton>
      </div>
    </div>
  );
}
