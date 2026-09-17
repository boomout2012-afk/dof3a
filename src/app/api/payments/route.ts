import { NextRequest } from "next/server";
import { handlePaymentRoute, paymentRpc, readPaymentBody } from "@/lib/payments/server";
import { studentRequestSchema } from "@/lib/payments/requests";
import { evidenceUrl, getPaymentSummary, processReceipt, startReceipt } from "@/lib/payments/operations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  return handlePaymentRoute(req, false, ({ db, userId, isAdmin }) => getPaymentSummary(db, userId, isAdmin));
}

export async function POST(req: NextRequest) {
  return handlePaymentRoute(req, false, async ({ db, userId }) => {
    const body = studentRequestSchema.parse(await readPaymentBody(req));
    switch (body.action) {
      case "create_order": return { order: await paymentRpc(db, "payment_create_order", { p_user_id: userId, p_account_id: body.accountId }) };
      case "start_receipt": return startReceipt(db, userId, body.orderId, body.mimeType);
      case "process_receipt": return processReceipt(db, userId, body.receiptId);
      case "file_url": return evidenceUrl(db, body.receiptId, "receipt", userId);
    }
  });
}
