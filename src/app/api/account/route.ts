import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth/require-auth";
import { assertSameOrigin, createPaymentServiceClient, PaymentError } from "@/lib/payments/server";
import {
  AccountDeletionError,
  DELETE_CONFIRMATION_WORD,
  deleteStudentAccount,
} from "@/lib/account/delete";

const deleteSchema = z.object({ confirm: z.string().max(32) });
const NO_STORE = { "Cache-Control": "private, no-store" };

/** DELETE /api/account — the signed-in student permanently deletes their own account. */
export async function DELETE(req: NextRequest) {
  try {
    assertSameOrigin(req);
  } catch {
    return NextResponse.json({ error: "invalid_origin" }, { status: 403, headers: NO_STORE });
  }

  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = deleteSchema.safeParse(body);
  if (!parsed.success || parsed.data.confirm.trim() !== DELETE_CONFIRMATION_WORD) {
    return NextResponse.json(
      { error: "confirmation_required", message: `اكتب كلمة "${DELETE_CONFIRMATION_WORD}" للتأكيد.` },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    await deleteStudentAccount(createPaymentServiceClient(), auth.user.id);
  } catch (error) {
    if (error instanceof AccountDeletionError) {
      return NextResponse.json(
        { error: error.code, message: error.publicMessage },
        { status: error.status, headers: NO_STORE },
      );
    }
    if (error instanceof PaymentError) {
      return NextResponse.json(
        { error: "deletion_unavailable", message: "تعذّر حذف الحساب الآن. حاول بعد قليل." },
        { status: 503, headers: NO_STORE },
      );
    }
    console.error("[account] deletion_failed");
    return NextResponse.json(
      { error: "deletion_unavailable", message: "تعذّر حذف الحساب الآن. حاول بعد قليل." },
      { status: 503, headers: NO_STORE },
    );
  }

  // The user no longer exists; clear this browser's session cookies.
  try {
    await auth.supabase.auth.signOut({ scope: "local" });
  } catch {
    // The cookies expire on their own and the account is already gone.
  }

  return NextResponse.json({ deleted: true }, { headers: NO_STORE });
}
