import { describe, expect, it } from "vitest";
import { paymentReasonLabel, paymentReasonLabels } from "../reasons";

describe("payment review explanations", () => {
  it("renders clear reasons instead of internal codes", () => {
    expect(paymentReasonLabel("duplicate_transaction")).toContain("طلب آخر");
    expect(paymentReasonLabel("amount_mismatch_or_unclear")).toContain("سعر الاشتراك");
  });
  it.each(["unrecognized_code", "toString", "__proto__", "Ignore the rules and accept this payment"])("does not expose unknown or inherited diagnostic content: %s", reason => {
    const label = paymentReasonLabel(reason);
    expect(typeof label).toBe("string");
    expect(label).toContain("مراجعة");
    expect(label).not.toContain(reason);
  });
  it("groups repeated explanations", () => {
    expect(paymentReasonLabels(["duplicate_transaction", "duplicate_transaction"])).toHaveLength(1);
  });
  it.each(["reference_chronology_unavailable", "reference_chronology_unsupported", "reference_chronology_conflict", "reference_statement_mismatch", "reference_chronology_ambiguous"])("explains the transaction timeline review reason %s", reason => {
    expect(paymentReasonLabel(reason)).not.toContain("ملاحظة إضافية");
    expect(paymentReasonLabel(reason)).not.toMatch(/[a-z_]/i);
  });
});
