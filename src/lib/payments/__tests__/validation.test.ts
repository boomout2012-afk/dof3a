import { describe, expect, it } from "vitest";
import { amountToMinor, normalizeIdentifier, parseReceiptDate, validateReceipt } from "@/lib/payments/validation";
import type { ReceiptEvidence } from "@/lib/payments/validation";
import type { PaymentBankAccount, PaymentOrder } from "@/lib/payments/types";

const account: PaymentBankAccount = {
  id: "a", bank: "ocash", display_name: "Test", account_number: "000000000000000000123",
  aliases: [], enabled: true, auto_accept_enabled: true,
  adapter_config: { validated: true, version: "ocash-en-v1", referenceMinLength: 19,
    referenceMaxLength: 19, referenceType: "digits", dateOrder: "DMY", currencyPolicy: "explicit",
    allowSuccessIcon: false, sharedReferenceValidated: true, validationEvidence: "Synthetic paired fixture" },
};
const order = {
  id: "o", account_id: "a", created_at: "2026-09-17T10:00:00Z", expires_at: "2026-09-18T10:00:00Z",
  snapshot: { bank: "ocash", price_minor: 1000000, currency: "SDG", account_number: account.account_number, aliases: [] },
} as unknown as PaymentOrder;
const evidence: ReceiptEvidence = {
  bank: "ocash", template: "ocash-en-v1", transaction_reference: "2609171201000000001",
  destination_account: account.account_number, amount: "10,000.00", currency: "SDG",
  currency_evidence: "amount_field", date: "17/09/2026", time: "12:01:00", status: "success",
  status_evidence: "text", destination_masked: false, issues: [], fee: null,
};
const now = new Date("2026-09-17T10:02:00Z");

describe("receipt field validation", () => {
  it("preserves leading zeros and IDs longer than JavaScript safe integers", () => {
    expect(normalizeIdentifier("٠٠٢٦ ٠٩١٧ ١٢٠١ ٠٠٠٠ ٠٠٠٠ ١")).toBe("002609171201000000001");
  });
  it("converts money exactly without floating point rounding or ambiguous separators", () => {
    expect(amountToMinor("١٠٬٠٠٠٫٥٠")).toBe(1000050);
    expect(amountToMinor("10,00")).toBeNull();
    expect(amountToMinor("-10")).toBeNull();
    expect(amountToMinor("1.001")).toBeNull();
  });
  it("handles Khartoum day-first, English month, and 12-hour times", () => {
    expect(parseReceiptDate("17/09/2026", "12:01:00 PM", "DMY")).toBe("2026-09-17T10:01:00.000Z");
    expect(parseReceiptDate("17-Sep-2026", "00:01:00", "DMY")).toBe("2026-09-16T22:01:00.000Z");
    expect(parseReceiptDate("31/02/2026", "10:00:00", "DMY")).toBeNull();
  });
  it("accepts complete matching evidence only for a validated enabled adapter", () => {
    expect(validateReceipt(evidence, order, account, now).accept).toBe(true);
    expect(validateReceipt(evidence, order, { ...account, auto_accept_enabled: false }, now).accept).toBe(false);
  });
  it("routes cropped, masked, currency-free and failed receipts to review", () => {
    for (const change of [{ transaction_reference: null }, { destination_masked: true },
      { currency: null }, { status: "failure" }, { date: null }, { issues: ["cropped"] }]) {
      expect(validateReceipt({ ...evidence, ...change } as ReceiptEvidence, order, account, now).accept).toBe(false);
    }
  });
  it("requires exact recipient and amount and uses the snapshotted account", () => {
    expect(validateReceipt({ ...evidence, destination_account: "123" }, order, account, now).accept).toBe(false);
    expect(validateReceipt({ ...evidence, amount: "10001" }, order, account, now).accept).toBe(false);
    expect(validateReceipt(evidence, order, { ...account, account_number: "999" }, now).accept).toBe(true);
  });
  it("does not accept stale or future transfers", () => {
    expect(validateReceipt({ ...evidence, date: "17/09/2025" }, order, account, now).accept).toBe(false);
    expect(validateReceipt({ ...evidence, time: "14:00:00" }, order, account, now).accept).toBe(false);
  });
  it("accepts a transfer made before checkout within the exact 72-hour submission window", () => {
    const submittedAt = new Date("2026-09-17T10:01:00Z");
    expect(validateReceipt({ ...evidence, date: "14/09/2026", time: "12:01:00" }, order, account, now, submittedAt).accept).toBe(true);
    expect(validateReceipt({ ...evidence, date: "14/09/2026", time: "12:00:59" }, order, account, now, submittedAt).reasons).toContain("transaction_date_outside_window");
  });
  it("uses the original submission timestamp when a check is retried later", () => {
    const submittedAt = new Date("2026-09-17T10:01:00Z");
    const retriedAt = new Date("2026-09-17T12:00:00Z");
    expect(validateReceipt({ ...evidence, date: "14/09/2026", time: "12:01:00" }, order, account, retriedAt, submittedAt).accept).toBe(true);
    expect(validateReceipt({ ...evidence, time: "12:06:00" }, order, account, retriedAt, submittedAt).accept).toBe(true);
    expect(validateReceipt({ ...evidence, time: "12:06:01" }, order, account, retriedAt, submittedAt).reasons).toContain("transaction_date_outside_window");
  });
  it("keeps checkout expiry while honoring an administrator's replacement deadline", () => {
    const later = new Date("2026-09-19T10:01:00Z");
    const laterEvidence = { ...evidence, date: "19/09/2026", time: "12:01:00" };
    expect(validateReceipt(laterEvidence, order, account, later, later).reasons).toContain("checkout_expired");
    expect(validateReceipt(laterEvidence, { ...order, replacement_expires_at: "2026-09-20T10:00:00Z" }, account, later, later).accept).toBe(true);
  });
  it("fails closed when the captured submission time is invalid", () => {
    expect(validateReceipt(evidence, order, account, now, new Date("invalid")).reasons).toContain("transaction_date_outside_window");
  });
  it.each([
    ["bok", "bankak-ar-v1", "10000000001"],
    ["ocash", "ocash-en-v1", "2609171201000000001"],
    ["fawri", "fawri-ar-v1", "012345678901"],
  ] as const)("keeps the %s reference as an exact digit string", (bank, template, reference) => {
    const bankAccount = { ...account, bank, adapter_config: { ...account.adapter_config, version: template, referenceMinLength: reference.length, referenceMaxLength: reference.length } };
    const result = validateReceipt({ ...evidence, bank, template, transaction_reference: reference }, { ...order, snapshot: { ...order.snapshot, bank } }, bankAccount, now);
    expect(result.accept).toBe(true);
    expect(result.fields.transaction_reference).toBe(reference);
  });
  it("does not accept a Fawri reference that lost its required leading zero", () => {
    const bankAccount = { ...account, bank: "fawri" as const, adapter_config: { ...account.adapter_config, version: "fawri-ar-v1", referenceMinLength: 12, referenceMaxLength: 12 } };
    expect(validateReceipt({ ...evidence, bank: "fawri", template: "fawri-ar-v1", transaction_reference: "112345678901" }, { ...order, snapshot: { ...order.snapshot, bank: "fawri" } }, bankAccount, now).reasons).toContain("invalid_or_missing_reference");
  });
  it("uses icon/currency interpretations only when explicitly configured", () => {
    const icon = { ...evidence, status_evidence: "icon", currency: null, currency_evidence: "absent" } as ReceiptEvidence;
    expect(validateReceipt(icon, order, account, now).accept).toBe(false);
    const configured = { ...account, adapter_config: { ...account.adapter_config, allowSuccessIcon: true, currencyPolicy: "account_sdg" as const } };
    expect(validateReceipt(icon, order, configured, now).accept).toBe(true);
  });
});
