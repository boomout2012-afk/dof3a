import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getAdminRole } from "@/lib/admin/roles";
import { assertSameOrigin, createPaymentServiceClient, PaymentError } from "@/lib/payments/server";
import { loginDestination } from "@/lib/auth/login-destination";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const credentials = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(1024),
  next: z.string().max(256).optional(),
  section: z.string().max(32).optional(),
}).strict();

async function readLoginBody(req: NextRequest): Promise<unknown> {
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    throw new PaymentError("invalid_request", 400);
  const reader = req.body?.getReader();
  if (!reader) throw new PaymentError("invalid_request", 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 8192) {
      await reader.cancel();
      throw new PaymentError("request_too_large", 413);
    }
    chunks.push(value);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new PaymentError("invalid_request", 400); }
}

function response(body: Record<string, string>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const parsed = credentials.safeParse(await readLoginBody(req));
    if (!parsed.success) return response({ error: "invalid_request", message: "راجع البريد الإلكتروني وكلمة المرور." }, 400);
    const { email, password, next, section } = parsed.data;
    const supabase = await createServerSupabaseClient();
    // This user is returned by the password exchange itself, not unverified
    // cookie data. Another getUser request here would verify the same login twice.
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      if (error.status === 429) return response({ error: "rate_limited", message: "محاولات كثيرة. انتظر قليلاً ثم حاول مجدداً." }, 429);
      if (!error.status || error.status >= 500) return response({ error: "login_unavailable", message: "تعذر الاتصال بخدمة الدخول. حاول مجدداً." }, 503);
      return response({ error: "invalid_credentials", message: "البريد الإلكتروني أو كلمة المرور غير صحيحة." }, 401);
    }
    if (!data.user || !data.session) return response({ error: "login_unavailable", message: "تعذر إكمال تسجيل الدخول. حاول مجدداً." }, 503);
    const role = await getAdminRole(createPaymentServiceClient(), data.user.id);
    return response({ destination: loginDestination(role, next, section) });
  } catch (error) {
    if (error instanceof PaymentError && [400, 403, 413].includes(error.status))
      return response({ error: error.code, message: "تعذر تنفيذ طلب الدخول. حدّث الصفحة وحاول مجدداً." }, error.status);
    // Never log credentials, provider response text, sessions or tokens.
    return response({ error: "login_unavailable", message: "تعذر الاتصال بخدمة الدخول. حاول مجدداً." }, 503);
  }
}
