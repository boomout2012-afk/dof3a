import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { requireAuth } from "@/lib/auth/require-auth";

export class PaymentError extends Error {
  constructor(public code: string, public status = 400, public publicMessage = "تعذر تنفيذ الطلب. راجع البيانات وحاول مجدداً.") { super(code); }
}

export function createPaymentServiceClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new PaymentError("payments_unavailable", 503, "خدمة الاشتراكات غير متاحة حالياً. حاول لاحقاً.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

export async function paymentRpc<T>(db: SupabaseClient, name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) {
    // Database domain codes are controlled by our migrations; never expose SQL/provider text.
    const code = /^[a-z_]+$/.test(error.message) ? error.message : "payment_operation_failed";
    const status = code.includes("rate_limit") ? 429 : code.includes("admin") || code.includes("forbidden") ? 403 : error.code === "P0001" ? 409 : 503;
    throw new PaymentError(code, status);
  }
  if (data === null) throw new PaymentError("payment_operation_failed", 503);
  return data as T;
}

export function checkQuery(error: unknown): void {
  if (error) throw new PaymentError("payments_unavailable", 503, "تعذر تحميل بيانات الدفع. حاول لاحقاً.");
}

export async function isPaymentAdmin(db: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await db.from("payment_admins").select("user_id").eq("user_id", userId).maybeSingle();
  checkQuery(error);
  return Boolean(data);
}

export function assertSameOrigin(req: NextRequest): void {
  const origin = req.headers.get("origin");
  if (!origin || origin !== new URL(req.url).origin) throw new PaymentError("invalid_origin", 403);
}

export async function readPaymentBody(req: NextRequest): Promise<unknown> {
  // Stream cap also covers requests without a Content-Length header.
  const reader = req.body?.getReader();
  if (!reader) throw new PaymentError("invalid_request");
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 1024 * 1024) { await reader.cancel(); throw new PaymentError("request_too_large", 413); }
    chunks.push(value);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new PaymentError("invalid_json"); }
}

type PaymentContext = { db: SupabaseClient; userId: string; isAdmin: boolean };
export async function handlePaymentRoute(req: NextRequest, adminOnly: boolean, handler: (context: PaymentContext) => Promise<unknown>) {
  try {
    if (req.method !== "GET") assertSameOrigin(req);
    const auth = await requireAuth();
    if (auth.error) return auth.error;
    const db = createPaymentServiceClient();
    const isAdmin = await isPaymentAdmin(db, auth.user.id);
    if (adminOnly && !isAdmin) throw new PaymentError("admin_required", 403, "هذه الصفحة مخصصة لإدارة المدفوعات.");
    const result = await handler({ db, userId: auth.user.id, isAdmin });
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof ZodError) return NextResponse.json({ error: "invalid_request", message: "راجع الحقول المطلوبة وصيغ البيانات." }, { status: 400 });
    if (error instanceof PaymentError) return NextResponse.json({ error: error.code, message: error.publicMessage }, { status: error.status, headers: { "Cache-Control": "no-store" } });
    console.error("[payments] operation_failed");
    return NextResponse.json({ error: "payments_unavailable", message: "خدمة الدفع غير متاحة مؤقتاً. حاول مجدداً." }, { status: 503 });
  }
}
