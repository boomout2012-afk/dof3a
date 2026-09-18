import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { getPaymentSummary } from "../operations";

describe("student receipt data privacy", () => {
  it.each([false, true])("omits other bank transaction anchors from billing for isAdmin=%s", async isAdmin => {
    const fields = {
      transaction_reference: "012345678901", destination_account: "00123", amount_minor: 10000,
      currency: "SDG", paid_at: "2026-09-18T10:00:00Z", status: "success",
    };
    const tableData: Record<string, unknown> = {
      payment_plans: null, payment_bank_accounts: [], payment_orders: [], subscription_grants: [],
      payment_receipts: [{ id: "receipt", order_id: "order", user_id: "student", created_at: "2026-09-18T11:00:00Z", status: "needs_review", reasons: ["reference_chronology_conflict"], fields: {
        ...fields,
        evidence: { private_provider_data: "not a billing field" },
        reference_chronology: { status: "needs_review", reason: "reference_chronology_conflict", lower: { reference: "OTHER-TRANSACTION", paid_at: "2026-09-18T12:00:00Z" } },
      } }],
    };
    const db = { from: (table: string) => {
      const result = { data: tableData[table], error: null };
      const query = { select: () => query, eq: () => query, order: () => query, limit: () => query, maybeSingle: () => Promise.resolve(result), then: (resolve: (result: unknown) => unknown) => Promise.resolve(result).then(resolve) };
      return query;
    } };
    const summary = await getPaymentSummary(db as never, "student", isAdmin);
    expect(summary.receipts[0].fields).toEqual(fields);
    expect(summary.receipts[0].reasons).toEqual(["reference_chronology_conflict"]);
    expect(JSON.stringify(summary)).not.toContain("OTHER-TRANSACTION");
    expect(JSON.stringify(summary)).not.toContain("private_provider_data");
  });
});
