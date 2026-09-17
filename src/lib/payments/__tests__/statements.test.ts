import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { parseCsv, normalizeStatementTable, parseStatement } from "@/lib/payments/statements";
import type { PaymentBankAccount } from "@/lib/payments/types";
const account = { account_number: "001234", aliases: [], bank: "bok", adapter_config: { dateOrder: "DMY", currencyPolicy: "explicit" } } as unknown as PaymentBankAccount;

describe("statement import review", () => {
  it("preserves a workbook identifier's explicit leading-zero format", async () => {
    const ExcelJS = (await import("exceljs")).default;
    const workbook = new ExcelJS.Workbook(); const sheet = workbook.addWorksheet("Statement");
    sheet.addRow(["reference", "credit", "currency", "date"]);
    sheet.addRow([123, "100", "SDG", "17/09/2026"]); sheet.getCell("A2").numFmt = "000000";
    const result = await parseStatement(Buffer.from(await workbook.xlsx.writeBuffer()), "xlsx", account);
    expect(result.rows[0].transaction_reference).toBe("000123");
  });
  it("preserves quoted CSV cells, embedded newlines and long leading-zero references", () => {
    expect(parseCsv('ref,note\r\n00012345678901234567,"a,b\nnext"')).toEqual([["ref", "note"], ["00012345678901234567", "a,b\nnext"]]);
  });
  it("rejects unclosed quotes rather than silently dropping rows", () => {
    expect(() => parseCsv('a,b\n1,"unterminated')).toThrow();
  });
  it("normalizes exact decimal amounts and distinguishes debit rows", () => {
    const result = normalizeStatementTable([
      ["transaction_reference", "amount", "currency", "paid_at", "status"],
      ["00012345678901234567", "10000.50", "SDG", "2026-09-17T10:00:00Z", "success"],
      ["00012345678901234568", "500", "SDG", "2026-09-17T11:00:00Z", "debit"],
    ], account);
    expect(result.rows[0]).toMatchObject({ transaction_reference: "00012345678901234567", amount_minor: 1000050, destination_account: "001234" });
    expect(result.rows[1].status).toBe("debit");
    expect(result.issues).toContain("verify_statement_account_and_coverage");
  });
  it("does not treat a generic unsigned amount as proof of a credit", () => {
    const result = normalizeStatementTable([["reference", "amount", "date"], ["123", "100", "17/09/2026"]], account);
    expect(result.issues.some((issue) => issue.includes("direction"))).toBe(true);
  });
  it("reads outgoing amounts when a statement contains separate zero-filled debit and credit columns", () => {
    const result = normalizeStatementTable([["reference", "credit", "debit", "currency", "date"], ["123", "0", "500", "SDG", "17/09/2026"]], account);
    expect(result.rows[0]).toMatchObject({ status: "debit", amount_minor: 50000 });
  });
  it("rejects duplicate reference rows with conflicting amounts for review", () => {
    const result = normalizeStatementTable([
      ["reference", "credit", "currency", "date"], ["123", "100", "SDG", "17/09/2026"], ["123", "200", "SDG", "17/09/2026"],
    ], account);
    expect(result.issues.some((issue) => issue.includes("duplicate_reference"))).toBe(true);
    expect(result.rows).toHaveLength(2);
  });
});
