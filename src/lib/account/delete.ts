import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminRole } from "@/lib/admin/roles";

/** The word the student types to confirm. Kept in one place for the UI and the API. */
export const DELETE_CONFIRMATION_WORD = "حذف";

export class AccountDeletionError extends Error {
  constructor(public code: string, public status: number, public publicMessage: string) {
    super(code);
  }
}

const RECEIPT_BUCKET = "payment-receipts";
const PENDING_ORDER_STATUSES = ["processing", "needs_review"] as const;
const REMOVE_BATCH = 100;

/**
 * Permanently deletes a student account.
 *
 * Order matters: every check and the receipt-image removal happen before the
 * auth user is deleted, so a failure leaves a working account the student can
 * retry with. Deleting the auth user then cascades to the profile and all study
 * data, and detaches payment rows (see migration 20261221120000).
 */
export async function deleteStudentAccount(db: SupabaseClient, userId: string): Promise<void> {
  // Admin accounts own audit history and payment configuration.
  const role = await getAdminRole(db, userId);
  if (role) {
    throw new AccountDeletionError(
      "admin_account",
      409,
      "حسابات الإدارة لا تُحذف من هنا. تواصل مع مالك المنصة.",
    );
  }

  // A payment under review may still need a decision or a refund.
  const pending = await db
    .from("payment_orders")
    .select("id")
    .eq("user_id", userId)
    .in("status", [...PENDING_ORDER_STATUSES])
    .limit(1);
  if (pending.error) throw unavailable();
  if ((pending.data ?? []).length > 0) {
    throw new AccountDeletionError(
      "payment_pending",
      409,
      "عندك دفعة قيد المراجعة. انتظر حتى تكتمل مراجعتها، أو راسلنا على contact@quadagents.ai لنحذف الحساب بعد تسويتها.",
    );
  }

  // Receipt images are personal data; remove them before the account goes.
  const receipts = await db
    .from("payment_receipts")
    .select("storage_path")
    .eq("user_id", userId);
  if (receipts.error) throw unavailable();
  const paths = (receipts.data ?? [])
    .map((row: { storage_path: unknown }) => row.storage_path)
    .filter((path): path is string => typeof path === "string" && path.length > 0);
  for (let i = 0; i < paths.length; i += REMOVE_BATCH) {
    const { error } = await db.storage.from(RECEIPT_BUCKET).remove(paths.slice(i, i + REMOVE_BATCH));
    if (error) throw unavailable();
  }

  const { error } = await db.auth.admin.deleteUser(userId);
  if (error) throw unavailable();
}

function unavailable(): AccountDeletionError {
  return new AccountDeletionError(
    "deletion_unavailable",
    503,
    "تعذّر حذف الحساب الآن. حاول بعد قليل، وإذا تكرر الخطأ راسلنا على contact@quadagents.ai.",
  );
}
