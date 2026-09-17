import { z } from "zod";
import { normalizeIdentifier } from "@/lib/payments/validation";

const id = z.string().uuid();
const reason = z.string().trim().min(3).max(1000);
const money = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const identifier = z.string().trim().min(1).max(128).transform(normalizeIdentifier);
export const statementRowSchema = z.object({
  transaction_reference: identifier, amount_minor: money, currency: z.literal("SDG"),
  paid_at: z.string().datetime({ offset: true }), destination_account: identifier,
  status: z.enum(["success", "debit", "reversal"]),
}).strict();
export const bankAdapterSchema = z.object({
  validated: z.boolean(), version: z.string().max(80),
  referenceMinLength: z.number().int().min(1).max(128),
  referenceMaxLength: z.number().int().min(1).max(128),
  referenceType: z.enum(["digits", "alphanumeric"]), dateOrder: z.enum(["DMY", "MDY"]),
  currencyPolicy: z.enum(["explicit", "account_sdg"]), allowSuccessIcon: z.boolean(),
  sharedReferenceValidated: z.boolean(), validationEvidence: z.string().max(2000),
}).strict().refine((config) => config.referenceMaxLength >= config.referenceMinLength);
export const planSchema = z.object({
  id: z.literal("premium_monthly").optional(), price_minor: money.nullable(), currency: z.literal("SDG"),
  duration_days: z.literal(30), limits: z.object({ chat: z.number().int().min(1).max(10000), quiz: z.number().int().min(1).max(10000), guide: z.number().int().min(1).max(10000) }).strict(),
  enabled: z.boolean(),
}).strict().refine((plan) => !plan.enabled || plan.price_minor !== null);
export const accountSchema = z.object({
  id: id.optional(), bank: z.enum(["bok", "ocash", "fawri"]), display_name: z.string().trim().min(1).max(100),
  account_number: z.string().max(128).transform(normalizeIdentifier),
  aliases: z.array(identifier).max(20), enabled: z.boolean(), auto_accept_enabled: z.boolean(),
  adapter_config: bankAdapterSchema,
}).strict().refine((account) => !account.enabled || account.account_number.length > 0)
  .refine((account) => !account.auto_accept_enabled || (account.adapter_config.validated && account.adapter_config.validationEvidence.trim().length > 0));
const upload = {
  fileName: z.string().min(1).max(255), mimeType: z.string().max(150), size: z.number().int().positive(),
};
export const studentRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create_order"), accountId: id }).strict(),
  z.object({ action: z.literal("start_receipt"), orderId: id, ...upload, size: upload.size.max(5 * 1024 * 1024), mimeType: z.enum(["image/jpeg", "image/png"]) }).strict(),
  z.object({ action: z.literal("process_receipt"), receiptId: id }).strict(),
  z.object({ action: z.literal("file_url"), receiptId: id }).strict(),
]);
export const adminRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save_plan"), plan: planSchema }).strict(),
  z.object({ action: z.literal("save_account"), account: accountSchema }).strict(),
  z.object({ action: z.literal("review"), orderId: id, decision: z.enum(["accept", "reject", "request_evidence", "revoke", "restore"]), reason, fields: statementRowSchema.optional() }).strict(),
  z.object({ action: z.literal("start_statement"), accountId: id, ...upload, size: upload.size.max(10 * 1024 * 1024), sha256: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
  z.object({ action: z.literal("process_statement"), statementId: id }).strict(),
  z.object({ action: z.literal("confirm_statement"), statementId: id, rows: z.array(statementRowSchema).max(1000), coverageStart: z.string().datetime({ offset: true }), coverageEnd: z.string().datetime({ offset: true }), complete: z.boolean() }).strict(),
  z.object({ action: z.literal("reconcile"), accountId: id }).strict(),
  z.object({ action: z.literal("match"), orderId: id, transactionId: id, reason }).strict(),
  z.object({ action: z.literal("unmatch"), orderId: id, reason }).strict(),
  z.object({ action: z.literal("file_url"), receiptId: id.optional(), statementId: id.optional() }).strict(),
]);
