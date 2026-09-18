import { NextRequest, NextResponse } from "next/server";
import { adminSession } from "@/lib/admin/server";
import { loginDestination } from "@/lib/auth/login-destination";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  try {
    const session = await adminSession();
    const destination = session ? loginDestination(session.role, req.nextUrl.searchParams.get("next"), req.nextUrl.searchParams.get("section")) : "/auth/login";
    const response = NextResponse.redirect(new URL(destination, req.url));
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch {
    return new NextResponse(
      "تعذّر التحقق من الحساب. أعد تحميل الصفحة للمحاولة.",
      { status: 503, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
