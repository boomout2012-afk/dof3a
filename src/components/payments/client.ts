"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export const bankNames = { bok: "بنكك · بنك الخرطوم", ocash: "O-Cash · بنك أم درمان الوطني", fawri: "فوري · بنك فيصل الإسلامي" };

export async function paymentRequest<T>(admin: boolean, body?: Record<string, unknown>, query = "", signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${admin ? "/api/admin/payments" : "/api/payments"}${!body && query ? `?${query}` : ""}`, {
    method: body ? "POST" : "GET", cache: "no-store", credentials: "same-origin", signal,
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.message || (response.status === 403 ? "هذه الصفحة متاحة لمسؤولي المدفوعات فقط." : "تعذّر إكمال الطلب. حاول مرة أخرى."));
  if (!data) throw new Error("لم تصل استجابة صالحة. أعد المحاولة.");
  return data as T;
}

export function usePaymentData<T>(admin = false, query = "", initialData?: T) {
  const initialQuery = useRef(initialData === undefined ? null : query);
  const [data, setData] = useState<T | null>(initialData ?? null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(initialData === undefined);
  const [refreshing, setRefreshing] = useState(false);
  const latestRequest = useRef(0);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    initialQuery.current = null;
    const request = ++latestRequest.current;
    setRefreshing(true);
    try { const result = await paymentRequest<T>(admin, undefined, query, signal); if (!signal?.aborted && request === latestRequest.current) { setData(result); setError(""); } }
    catch (cause) { if (!signal?.aborted && request === latestRequest.current) setError(cause instanceof Error ? cause.message : "تعذّر تحميل المدفوعات."); }
    finally { if (!signal?.aborted && request === latestRequest.current) { setLoading(false); setRefreshing(false); } }
  }, [admin, query]);
  useEffect(() => {
    if (initialQuery.current === query) return;
    initialQuery.current = null;
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, [refresh, query]);
  return { data, error, loading, refreshing, refresh };
}

export interface SignedUpload { bucket: string; path: string; token: string; receiptId?: string; statementId?: string }

export async function uploadEvidence(ticket: SignedUpload, file: File) {
  const extension = ticket.path.split(".").pop()?.toLowerCase();
  const mimeByExtension: Record<string, string> = { csv: "text/csv", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pdf: "application/pdf", png: "image/png", jpg: "image/jpeg" };
  const { error } = await createClient().storage.from(ticket.bucket).uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: mimeByExtension[extension || ""] || file.type });
  if (error) throw new Error("تعذّر رفع الملف. تحقق من اتصالك وأعد المحاولة.");
}

export async function fileDigest(file: File) {
  const bytes = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function money(minor: number | null | undefined) {
  return minor == null ? "لم يُحدد بعد" : `${new Intl.NumberFormat("ar-SD", { maximumFractionDigits: 2 }).format(minor / 100)} ج.س`;
}

export function dateTime(value?: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return "—";
  return new Intl.DateTimeFormat("ar-SD", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Khartoum" }).format(new Date(value));
}

export function localInput(value?: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return "";
  return new Date(Date.parse(value) + 2 * 60 * 60 * 1000).toISOString().slice(0, 16);
}

export function khartoumISO(value: string) { return value ? new Date(`${value}:00+02:00`).toISOString() : ""; }
