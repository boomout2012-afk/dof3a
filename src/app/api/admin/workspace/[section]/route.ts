import { NextRequest, NextResponse } from "next/server";
import { adminRoute, checked } from "@/lib/admin/server";
import { type AdminArea } from "@/lib/admin/permissions";
import { PaymentError } from "@/lib/payments/server";
import { z } from "zod";
export const dynamic = "force-dynamic";
const areas: Record<string, AdminArea> = {
  overview: "overview",
  students: "students",
  audit: "audit",
};
export async function GET(
  req: NextRequest,
  props: { params: Promise<{ section: string }> },
) {
  const params = await props.params;
  const section = params.section;
  if (!Object.hasOwn(areas, section))
    return NextResponse.json({ message: "غير موجود" }, { status: 404 });
  return adminRoute(req, areas[section], async ({ db, user }) => {
    const page = z.coerce
      .number()
      .int()
      .min(1)
      .max(100000)
      .parse(req.nextUrl.searchParams.get("page") || 1);
    const search = z
      .string()
      .max(100)
      .parse(req.nextUrl.searchParams.get("search") || "");
    if (section === "overview")
      return checked(await db.rpc("admin_overview", { p_actor: user.id }));
    if (section === "students") {
      const id = req.nextUrl.searchParams.get("id");
      if (!id)
        return checked(
          await db.rpc("admin_students", {
            p_actor: user.id,
            p_search: search,
            p_page: page,
          }),
        );
      z.string().uuid().parse(id);
      const account = await db.auth.admin.getUserById(id);
      if (account.error || !account.data.user)
        throw new PaymentError("not_found", 404);
      const [grants, orders, usage] = await Promise.all([
        db
          .from("subscription_grants")
          .select("id,order_id,starts_at,expires_at,revoked_at,limits")
          .eq("user_id", id)
          .order("starts_at", { ascending: false })
          .limit(100),
        db
          .from("payment_orders")
          .select("id,status,reconciliation_status,created_at,snapshot")
          .eq("user_id", id)
          .order("created_at", { ascending: false })
          .limit(25),
        db
          .from("daily_usage")
          .select("feature,count,usage_date")
          .eq("user_id", id)
          .order("usage_date", { ascending: false })
          .limit(21),
      ]);
      return {
        id,
        email: account.data.user.email,
        name: typeof account.data.user.user_metadata?.full_name === "string"
          ? account.data.user.user_metadata.full_name : "",
        grants: checked(grants),
        orders: checked(orders),
        usage: checked(usage),
      };
    }
    if (section === "audit") {
      const result = await db
        .from("admin_audit_events")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .order("id")
        .range((page - 1) * 25, page * 25 - 1);
      return { rows: checked(result), total: result.count };
    }
    throw new PaymentError("not_found", 404);
  });
}
