import "server-only";
import { requireAuth } from "@/lib/auth/require-auth";
import {
  createPaymentServiceClient,
  isPaymentAdmin,
  PaymentError,
  assertSameOrigin,
} from "@/lib/payments/server";
import { canAccess, type AdminRole, type AdminArea } from "./permissions";
import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";

export async function getAdminRole(
  db: ReturnType<typeof createPaymentServiceClient>,
  userId: string,
): Promise<AdminRole | null> {
  const { data, error } = await db
    .from("admin_memberships")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();
  if (error && !["PGRST205", "42P01"].includes(error.code))
    throw new PaymentError("admin_unavailable", 503);
  if (data && ["owner", "payments"].includes(data.role)) return data.role;
  // The membership table is authoritative once installed. Only consult the
  // legacy role table on databases that have not received the admin migration.
  // This also avoids a second database request for every ordinary student.
  return error && (await isPaymentAdmin(db, userId)) ? "payments" : null;
}
export async function adminSession() {
  const auth = await requireAuth();
  if (auth.error) return null;
  const db = createPaymentServiceClient();
  const role = await getAdminRole(db, auth.user.id);
  return { db, user: auth.user, role };
}
export async function adminRoute(
  req: NextRequest,
  area: AdminArea,
  handler: (
    session: NonNullable<Awaited<ReturnType<typeof adminSession>>>,
  ) => Promise<unknown>,
) {
  try {
    if (req.method !== "GET") assertSameOrigin(req);
    const session = await adminSession();
    if (!session)
      return NextResponse.json(
        { message: "سجّل دخولك أولاً." },
        { status: 401 },
      );
    if (!canAccess(session.role, area))
      return NextResponse.json(
        { message: "ليس لديك صلاحية لهذا القسم." },
        { status: 403 },
      );
    return NextResponse.json(await handler(session), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (error instanceof ZodError)
      return NextResponse.json(
        { message: "راجع الحقول المطلوبة وصيغ البيانات." },
        { status: 400 },
      );
    const status = error instanceof PaymentError ? error.status : 503;
    return NextResponse.json(
      {
        message:
          status === 400
            ? "تعذّر حفظ التغيير. راجع البيانات والسبب."
            : "تعذّر تحميل الإدارة. تحقق من إعداد قاعدة البيانات ثم حاول مجدداً.",
      },
      { status },
    );
  }
}
export function checked<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw new PaymentError("admin_database_unavailable", 503);
  return result.data;
}
