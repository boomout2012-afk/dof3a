import { NextResponse } from "next/server";
import { adminSession } from "@/lib/admin/server";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const session = await adminSession();
    if (!session)
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    return NextResponse.json(
      {
        role: session.role,
        email: session.user.email,
        name: typeof session.user.user_metadata?.full_name === "string" ? session.user.user_metadata.full_name : "",
        destination: session.role ? "/admin" : "/dashboard",
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return NextResponse.json(
      { message: "تعذّر التحقق من صلاحيات الحساب." },
      { status: 503 },
    );
  }
}
