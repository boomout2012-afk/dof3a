import { NextRequest, NextResponse } from "next/server";
import { adminSession } from "@/lib/admin/server";
import { getAdminPaymentSection } from "@/lib/payments/admin-navigation";
import { canAccess, adminArea } from "@/lib/admin/permissions";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  try {
    const session = await adminSession();
    if (!session) return NextResponse.redirect(new URL("/auth/login", req.url));
    const next = req.nextUrl.searchParams.get("next");
    const safe =
      next &&
      /^\/admin(?:\/(?:payments|students|audit|account|plans|banks))?$/.test(next) &&
      canAccess(session.role, adminArea(next));
    const url = new URL(
      safe ? next! : session.role ? "/admin" : "/dashboard",
      req.url,
    );
    if (safe && next === "/admin/payments")
      url.searchParams.set(
        "section",
        getAdminPaymentSection(req.nextUrl.searchParams.get("section")),
      );
    return NextResponse.redirect(url);
  } catch {
    return new NextResponse(
      "تعذّر التحقق من الحساب. أعد تحميل الصفحة للمحاولة.",
      { status: 503 },
    );
  }
}
