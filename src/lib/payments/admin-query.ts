import { z } from "zod";
import { normalizeIdentifier } from "./validation";

const page = z.coerce.number().int().min(1).max(1000000).default(1);
const search = z
  .string()
  .trim()
  .max(128)
  .transform(normalizeIdentifier)
  .pipe(z.string().regex(/^[A-Z0-9-]*$/))
  .default("");

export const adminPaymentQuerySchema = z
  .object({
    view: z
      .enum([
        "all",
        "orders",
        "statements",
        "audit",
        "plans",
        "banks",
        "settings",
      ])
      .default("all"),
    orderPage: page,
    statementPage: page,
    transactionPage: page,
    auditPage: page,
    pageSize: z.coerce.number().int().min(1).max(50).default(25),
    orderStatus: z
      .enum([
        "all",
        "awaiting_receipt",
        "processing",
        "accepted",
        "needs_review",
        "rejected",
        "awaiting_statement",
        "matched",
        "flagged",
      ])
      .default("all"),
    orderSearch: search,
    statementStatus: z
      .enum(["all", "uploaded", "preview", "confirmed"])
      .default("all"),
    transactionStatus: z
      .enum(["all", "unclaimed", "reversal"])
      .default("unclaimed"),
    transactionSearch: search,
    transactionAccountId: z.string().uuid().optional(),
  })
  .strict();
