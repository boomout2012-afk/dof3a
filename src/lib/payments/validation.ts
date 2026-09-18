import { z } from "zod";
import type { Bank, PaymentBankAccount, PaymentFields, PaymentOrder } from "@/lib/payments/types";

export const TEMPLATE_BY_BANK: Record<Bank, string> = {
  bok: "bankak-ar-v1", ocash: "ocash-en-v1", fawri: "fawri-ar-v1",
};
const REFERENCE_BY_BANK: Record<Bank, RegExp> = {
  bok: /^\d{11}$/, ocash: /^\d{19}$/, fawri: /^0\d{11}$/,
};
export const receiptEvidenceSchema = z.object({
  bank: z.enum(["bok", "ocash", "fawri", "unknown"]),
  template: z.string().max(80).nullable(),
  transaction_reference: z.string().max(128).nullable(),
  destination_account: z.string().max(128).nullable(),
  destination_masked: z.boolean(),
  amount: z.string().max(80).nullable(), currency: z.string().max(20).nullable(),
  currency_evidence: z.enum(["amount_field", "ui_icon", "absent"]),
  date: z.string().max(60).nullable(), time: z.string().max(40).nullable(),
  status: z.enum(["success", "failure", "pending", "unknown"]),
  status_evidence: z.enum(["text", "icon", "none"]),
  fee: z.string().max(80).nullable(), issues: z.array(z.string().max(200)).max(30),
}).strict();
export type ReceiptEvidence = z.infer<typeof receiptEvidenceSchema>;

export function normalizeDigits(value: string): string {
  return value.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0));
}

export function normalizeIdentifier(value: string): string {
  return normalizeDigits(value).replace(/[\s\u200e\u200f\u061c]/g, "").toUpperCase();
}

export function amountToMinor(value: string | null): number | null {
  if (!value) return null;
  const amount = normalizeDigits(value).trim().replace(/٬/g, ",").replace(/٫/g, ".");
  // Accept explicit decimal/grouping conventions; never silently turn 10,00 into 1000.
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(amount)) return null;
  const [whole, fraction = ""] = amount.replace(/,/g, "").split(".");
  const result = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
  return result > BigInt(0) && result <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(result) : null;
}

export function parseReceiptDate(date: string | null, time: string | null, order: "DMY" | "MDY"): string | null {
  if (!date || !time) return null;
  const d = normalizeDigits(date).trim();
  const t = normalizeDigits(time).trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!t) return null;
  let year: number, month: number, day: number;
  const named = d.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  const numeric = d.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  const iso = d.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (named) {
    day = Number(named[1]); year = Number(named[3]);
    month = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(named[2].toLowerCase()) + 1;
  } else if (numeric) {
    year = Number(numeric[3]); month = Number(numeric[order === "DMY" ? 2 : 1]); day = Number(numeric[order === "DMY" ? 1 : 2]);
  } else if (iso) {
    year = Number(iso[1]); month = Number(iso[2]); day = Number(iso[3]);
  } else return null;
  let hour = Number(t[1]); const minute = Number(t[2]); const second = Number(t[3] || 0);
  if (t[4]) {
    if (hour < 1 || hour > 12) return null;
    hour = hour % 12 + (t[4].toUpperCase() === "PM" ? 12 : 0);
  }
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null;
  const local = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (local.getUTCMonth() !== month - 1 || local.getUTCDate() !== day) return null;
  // Current supported receipts use the configured Africa/Khartoum local time (UTC+02).
  return new Date(local.getTime() - 2 * 60 * 60 * 1000).toISOString();
}

export function validateReceipt(evidence: ReceiptEvidence, order: PaymentOrder, account: PaymentBankAccount, now = new Date(), submittedAt = now) {
  const config = account.adapter_config;
  const reasons: string[] = [];
  if (!account.enabled || !account.auto_accept_enabled || !config?.validated || !config.validationEvidence?.trim()) reasons.push("automatic_checks_disabled");
  if (evidence.bank !== order.snapshot.bank || evidence.template !== TEMPLATE_BY_BANK[order.snapshot.bank] || config.version !== evidence.template) reasons.push("unsupported_receipt_template");
  if (evidence.status !== "success" || evidence.status_evidence === "none" || (evidence.status_evidence === "icon" && !config.allowSuccessIcon)) reasons.push("success_not_established");
  const reference = evidence.transaction_reference ? normalizeIdentifier(evidence.transaction_reference) : null;
  const referencePattern = config.referenceType === "digits" ? /^\d+$/ : /^[A-Z0-9]+$/;
  if (!reference || !referencePattern.test(reference) || !REFERENCE_BY_BANK[order.snapshot.bank].test(reference) || reference.length < config.referenceMinLength || reference.length > config.referenceMaxLength) reasons.push("invalid_or_missing_reference");
  const destination = evidence.destination_account ? normalizeIdentifier(evidence.destination_account) : null;
  const destinations = [order.snapshot.account_number, ...(order.snapshot.aliases || [])].map(normalizeIdentifier);
  if (evidence.destination_masked || !destination || !destinations.includes(destination)) reasons.push("recipient_mismatch_or_unclear");
  const amount = amountToMinor(evidence.amount);
  if (amount !== order.snapshot.price_minor) reasons.push("amount_mismatch_or_unclear");
  let currency = evidence.currency?.trim().toUpperCase() || null;
  const explicitCurrency = evidence.currency_evidence === "amount_field";
  if (!explicitCurrency && config.currencyPolicy === "account_sdg" && (!currency || currency === "SDG")) currency = "SDG";
  else if (!explicitCurrency) currency = null;
  if (currency !== order.snapshot.currency) reasons.push("currency_mismatch_or_unclear");
  const paidAt = parseReceiptDate(evidence.date, evidence.time, config.dateOrder);
  const timestamp = paidAt ? Date.parse(paidAt) : NaN;
  const tolerance = 5 * 60 * 1000;
  // Use the server's immutable receipt creation time, including on retries.
  // A transfer can predate checkout by up to 72 hours before its submission.
  const submission = submittedAt.getTime();
  if (!Number.isFinite(timestamp) || !Number.isFinite(submission) || timestamp < submission - 72 * 60 * 60 * 1000 || timestamp > submission + tolerance || timestamp > now.getTime() + tolerance) reasons.push("transaction_date_outside_window");
  if (now.getTime() > Date.parse(order.replacement_expires_at || order.expires_at)) reasons.push("checkout_expired");
  if (evidence.issues.length) reasons.push("receipt_needs_review");
  const fields: PaymentFields = {
    transaction_reference: reference, destination_account: destination,
    amount_minor: amount, currency, paid_at: paidAt, status: evidence.status,
  };
  return { accept: reasons.length === 0, reasons, fields };
}

export function imageMime(bytes: Uint8Array): "image/jpeg" | "image/png" | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  const png = [137, 80, 78, 71, 13, 10, 26, 10];
  return png.every((byte, index) => bytes[index] === byte) ? "image/png" : null;
}
