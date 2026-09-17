import { NextRequest } from "next/server";
import {
  PaymentError,
  handlePaymentRoute,
  paymentRpc,
  readPaymentBody,
} from "@/lib/payments/server";
import { adminRequestSchema } from "@/lib/payments/requests";
import { evidenceUrl, getAdminPaymentSummary } from "@/lib/payments/operations";
import { processStatement, startStatement } from "@/lib/payments/statements";
import type { PaymentStatement } from "@/lib/payments/types";
import { adminPaymentQuerySchema } from "@/lib/payments/admin-query";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  return handlePaymentRoute(req, true, ({ db }) =>
    getAdminPaymentSummary(
      db,
      adminPaymentQuerySchema.parse(
        Object.fromEntries(req.nextUrl.searchParams),
      ),
    ),
  );
}

export async function POST(req: NextRequest) {
  return handlePaymentRoute(req, true, async ({ db, userId }) => {
    const body = adminRequestSchema.parse(await readPaymentBody(req));
    switch (body.action) {
      case "save_plan":
        return {
          plan: await paymentRpc(db, "payment_configure", {
            p_actor_id: userId,
            p_kind: "plan",
            p_data: body.plan,
          }),
        };
      case "save_account":
        return {
          account: await paymentRpc(db, "payment_configure", {
            p_actor_id: userId,
            p_kind: "account",
            p_data: body.account,
          }),
        };
      case "review":
        return {
          order: await paymentRpc(db, "payment_review", {
            p_actor_id: userId,
            p_order_id: body.orderId,
            p_action: body.decision === "accept" ? "approve" : body.decision,
            p_reason: body.reason,
            p_fields: body.fields || null,
          }),
        };
      case "start_statement":
        return startStatement(
          db,
          userId,
          body.accountId,
          body.fileName,
          body.sha256,
        );
      case "process_statement":
        return processStatement(db, userId, body.statementId);
      case "confirm_statement": {
        if (Date.parse(body.coverageEnd) <= Date.parse(body.coverageStart))
          throw new PaymentError("invalid_statement_coverage");
        const result = await paymentRpc<{ statement: PaymentStatement }>(
          db,
          "statement_confirm",
          {
            p_actor_id: userId,
            p_statement_id: body.statementId,
            p_rows: body.rows,
            p_coverage_start: body.coverageStart,
            p_coverage_end: body.coverageEnd,
            p_complete: body.complete,
          },
        );
        return {
          ...result,
          reconciliation: await paymentRpc(db, "payment_reconcile", {
            p_actor_id: userId,
            p_account_id: result.statement.account_id,
          }),
        };
      }
      case "reconcile":
        return paymentRpc(db, "payment_reconcile", {
          p_actor_id: userId,
          p_account_id: body.accountId,
        });
      case "match":
        return paymentRpc(db, "payment_match", {
          p_actor_id: userId,
          p_order_id: body.orderId,
          p_transaction_id: body.transactionId,
          p_reason: body.reason,
        });
      case "unmatch":
        return paymentRpc(db, "payment_unmatch", {
          p_actor_id: userId,
          p_order_id: body.orderId,
          p_reason: body.reason,
        });
      case "file_url": {
        if (Boolean(body.receiptId) === Boolean(body.statementId))
          throw new PaymentError("invalid_request");
        return evidenceUrl(
          db,
          body.receiptId || body.statementId!,
          body.receiptId ? "receipt" : "statement",
        );
      }
    }
  });
}
