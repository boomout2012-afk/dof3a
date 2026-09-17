import { describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
vi.mock("server-only", () => ({}));
import { adminPaymentQuerySchema } from "@/lib/payments/admin-query";
import { getAdminPaymentSummary } from "@/lib/payments/operations";

type Row = Record<string, unknown>;
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const OLD_ORDER = "22222222-2222-4222-8222-222222222222";
const TRANSACTION = "33333333-3333-4333-8333-333333333333";

// Use the actual Supabase query builder and mock the HTTP boundary. This tests
// generated filtering/ranges/count requests as well as summary mapping.
function fixture(tables: Record<string, Row[]> = {}, omitCounts = false) {
  const requests: { table: string; query: URLSearchParams; method: string }[] =
    [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const table = url.pathname.split("/").pop()!;
    const query = url.searchParams;
    const method = init?.method || "GET";
    requests.push({ table, query, method });
    let rows = [...(tables[table] || [])];
    for (const [column, filter] of Array.from(query.entries())) {
      if (["select", "order", "offset", "limit"].includes(column)) continue;
      if (column === "or") {
        const ids = filter
          .slice(1, -1)
          .split(",")
          .map((item) => item.split(".eq."));
        rows = rows.filter((row) =>
          ids.some(([key, value]) => String(row[key]).toUpperCase() === value),
        );
      } else if (filter.startsWith("eq."))
        rows = rows.filter(
          (row) =>
            String(
              Array.isArray(row[column]) && !(row[column] as unknown[]).length
                ? "{}"
                : row[column],
            ) === filter.slice(3),
        );
      else if (filter.startsWith("in.("))
        rows = rows.filter((row) =>
          filter.slice(4, -1).split(",").includes(String(row[column])),
        );
      else if (filter.startsWith("gte."))
        rows = rows.filter((row) => String(row[column]) >= filter.slice(4));
      else if (filter.startsWith("ilike."))
        rows = rows.filter((row) =>
          String(row[column] || "")
            .toUpperCase()
            .includes(filter.slice(6).replace(/%/g, "")),
        );
      else if (filter === "is.null")
        rows = rows.filter(
          (row) => row[column] === null || row[column] === undefined,
        );
      else throw new Error(`Unhandled fixture filter: ${column}=${filter}`);
    }
    const ordering = (query.get("order") || "")
      .split(",")
      .filter(Boolean)
      .map((item) => item.split("."));
    rows.sort((left, right) => {
      for (const [key, direction] of ordering) {
        const result = String(left[key]).localeCompare(String(right[key]));
        if (result) return direction === "desc" ? -result : result;
      }
      return 0;
    });
    const count = rows.length;
    const offset = Number(query.get("offset") || 0);
    const limit = Number(query.get("limit") || 1000);
    const headers = new Headers({ "content-type": "application/json" });
    if (!omitCounts)
      headers.set(
        "content-range",
        `${offset}-${Math.max(offset, Math.min(offset + limit, count) - 1)}/${count}`,
      );
    rows = rows.slice(offset, offset + limit);
    return new Response(method === "HEAD" ? null : JSON.stringify(rows), {
      status: 200,
      headers,
    });
  });
  const db = createClient("https://synthetic.example", "synthetic-test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch },
  });
  return { db, requests };
}

describe("admin pagination request validation", () => {
  it("defaults to bounded independent pages and normalizes Arabic reference digits", () => {
    expect(
      adminPaymentQuerySchema.parse({ orderSearch: " ٠٠١٢٣ " }),
    ).toMatchObject({
      orderPage: 1,
      statementPage: 1,
      transactionPage: 1,
      auditPage: 1,
      pageSize: 25,
      orderSearch: "00123",
      transactionStatus: "unclaimed",
    });
  });
  it.each([
    { orderPage: "0" },
    { auditPage: "-1" },
    { pageSize: "51" },
    { transactionPage: "1.5" },
    { statementPage: "Infinity" },
    { orderStatus: "anything" },
    { transactionAccountId: "not-a-uuid" },
    { orderSearch: "x),status.eq.accepted" },
    { transactionSearch: "%" },
    { userId: ACCOUNT },
  ])("rejects invalid bounds, filters and query syntax: %j", (query) => {
    expect(adminPaymentQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe("admin summary pagination", () => {
  it("finds an old unresolved order beyond 1,000 newer orders with all its evidence and authoritative counts", async () => {
    const newOrders = Array.from({ length: 1005 }, (_, index) => ({
      id: `new-${index}`,
      status: "accepted",
      reconciliation_status: "matched",
      created_at: "2026-09-17",
    }));
    const oldOrder = {
      id: OLD_ORDER,
      status: "needs_review",
      reconciliation_status: "awaiting_statement",
      created_at: "2025-01-01",
    };
    const { db, requests } = fixture({
      payment_orders: [...newOrders, oldOrder],
      payment_receipts: [
        ...newOrders.map((order) => ({
          id: `receipt-${order.id}`,
          order_id: order.id,
        })),
        { id: "old-receipt", order_id: OLD_ORDER },
      ],
      subscription_grants: [{ id: "old-grant", order_id: OLD_ORDER }],
      payment_matches: [
        { id: "old-match", order_id: OLD_ORDER, transaction_id: TRANSACTION },
      ],
    });
    const result = await getAdminPaymentSummary(
      db,
      adminPaymentQuerySchema.parse({ orderStatus: "needs_review" }),
    );
    expect(result.orders).toEqual([oldOrder]);
    expect(result.receipts.map((row) => row.id)).toEqual(["old-receipt"]);
    expect(result.grants?.map((row) => row.id)).toEqual(["old-grant"]);
    expect(result.matches.map((row) => row.order_id)).toEqual([OLD_ORDER]);
    expect(result.metrics).toMatchObject({
      review: 1,
      matched: 1005,
      awaiting: 0,
      flagged: 0,
    });
    expect(result.pagination?.orders).toEqual({
      page: 1,
      pageSize: 25,
      total: 1,
      hasNext: false,
    });
    for (const table of [
      "payment_receipts",
      "subscription_grants",
      "payment_matches",
    ]) {
      expect(
        requests
          .find((request) => request.table === table)
          ?.query.get("order_id"),
      ).toBe(`in.(${OLD_ORDER})`);
    }
  });

  it("pages each section independently and counts before slicing", async () => {
    const rows = Array.from({ length: 12 }, (_, index) => ({
      id: String(index).padStart(2, "0"),
      created_at: "2026-09-17",
      issues: [],
      flags: [],
      reversed: false,
    }));
    const { db } = fixture({
      payment_orders: rows,
      payment_statement_imports: rows,
      payment_bank_transactions: rows,
      payment_audit_events: rows,
    });
    const result = await getAdminPaymentSummary(
      db,
      adminPaymentQuerySchema.parse({
        orderPage: "2",
        statementPage: "3",
        transactionPage: "1",
        auditPage: "4",
        pageSize: "3",
        transactionStatus: "all",
      }),
    );
    expect(result.orders.map((row) => row.id)).toEqual(["08", "07", "06"]);
    expect(result.statements.map((row) => row.id)).toEqual(["05", "04", "03"]);
    expect(result.transactions.map((row) => row.id)).toEqual([
      "11",
      "10",
      "09",
    ]);
    expect(result.audit.map((row) => row.id)).toEqual(["02", "01", "00"]);
    expect(result.pagination?.orders).toMatchObject({
      page: 2,
      total: 12,
      hasNext: true,
    });
    expect(result.pagination?.audit).toMatchObject({
      page: 4,
      total: 12,
      hasNext: false,
    });
  });

  it("loads transaction matches even when their orders are on another page and filters unclaimed credits at the database", async () => {
    const base = {
      account_id: ACCOUNT,
      reversed: false,
      flags: [],
      created_at: "2026-09-17",
    };
    const tables = {
      payment_bank_transactions: [
        { ...base, id: TRANSACTION, payment_matches: { order_id: OLD_ORDER } },
        { ...base, id: "unclaimed", payment_matches: null },
      ],
      payment_matches: [
        { id: "match", transaction_id: TRANSACTION, order_id: OLD_ORDER },
      ],
    };
    const all = fixture(tables);
    const result = await getAdminPaymentSummary(
      all.db,
      adminPaymentQuerySchema.parse({ transactionStatus: "all" }),
    );
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0].transaction_id).toBe(TRANSACTION);
    const unclaimed = fixture(tables);
    const filtered = await getAdminPaymentSummary(unclaimed.db);
    expect(filtered.transactions.map((row) => row.id)).toEqual(["unclaimed"]);
    expect(
      unclaimed.requests
        .find((request) => request.table === "payment_bank_transactions")
        ?.query.get("payment_matches"),
    ).toBe("is.null");
  });

  it("checks coverage independently of the visible statement page and its status filter", async () => {
    const { db } = fixture({
      payment_bank_accounts: [
        { id: ACCOUNT, bank: "ocash", enabled: true, adapter_config: {} },
      ],
      payment_statement_imports: [
        {
          id: "draft",
          account_id: ACCOUNT,
          status: "preview",
          issues: [],
          created_at: "2026-09-17",
        },
        {
          id: "coverage",
          account_id: ACCOUNT,
          status: "confirmed",
          complete: true,
          coverage_end: "2099-01-01",
          issues: [],
          created_at: "2026-01-01",
        },
      ],
    });
    const result = await getAdminPaymentSummary(
      db,
      adminPaymentQuerySchema.parse({ statementStatus: "preview" }),
    );
    expect(result.statements.map((row) => row.id)).toEqual(["draft"]);
    expect(result.metrics.statementCoverageMissing).toBe(0);
  });

  it("continues reading scoped evidence beyond the PostgREST cap", async () => {
    const receipts = Array.from({ length: 1002 }, (_, index) => ({
      id: String(index).padStart(4, "0"),
      order_id: OLD_ORDER,
    }));
    const { db, requests } = fixture({
      payment_orders: [{ id: OLD_ORDER }],
      payment_receipts: receipts,
    });
    const result = await getAdminPaymentSummary(db);
    expect(result.receipts).toHaveLength(1002);
    expect(
      requests
        .filter((request) => request.table === "payment_receipts")
        .map((request) => request.query.get("offset")),
    ).toEqual(["0", "1000"]);
  });

  it("fails instead of reporting zero metrics when exact counts are unavailable", async () => {
    const { db } = fixture({}, true);
    await expect(getAdminPaymentSummary(db)).rejects.toMatchObject({
      code: "payments_unavailable",
      status: 503,
    });
  });
});

describe("admin tab query scope", () => {
  it.each([
    ["plans", ["payment_plans"]],
    ["banks", ["payment_bank_accounts"]],
    ["settings", ["payment_plans", "payment_bank_accounts"]],
    ["audit", ["payment_audit_events"]],
  ] as const)("loads only required tables for %s", async (view, tables) => {
    const { db, requests } = fixture();
    await getAdminPaymentSummary(db, adminPaymentQuerySchema.parse({ view }));
    expect(requests.map((r) => r.table).sort()).toEqual([...tables].sort());
  });
  it("keeps order evidence and matching candidates without fetching statement drafts or audit history", async () => {
    const { db, requests } = fixture({
      payment_orders: [{ id: OLD_ORDER }],
      payment_bank_transactions: [
        { id: TRANSACTION, reversed: false, flags: [] },
      ],
    });
    await getAdminPaymentSummary(
      db,
      adminPaymentQuerySchema.parse({ view: "orders" }),
    );
    const tables = requests.map((r) => r.table);
    expect(tables).toEqual(
      expect.arrayContaining([
        "payment_orders",
        "payment_receipts",
        "subscription_grants",
        "payment_matches",
        "payment_bank_transactions",
      ]),
    );
    expect(tables).not.toEqual(
      expect.arrayContaining(["payment_statement_imports"]),
    );
    expect(tables).not.toContain("payment_audit_events");
    expect(tables).not.toContain("payment_plans");
  });
  it("loads statement reconciliation without fetching order evidence", async () => {
    const { db, requests } = fixture();
    await getAdminPaymentSummary(
      db,
      adminPaymentQuerySchema.parse({ view: "statements" }),
    );
    expect(requests.map((r) => r.table)).toContain("payment_statement_imports");
    expect(
      requests
        .filter((r) => r.table === "payment_orders")
        .every((r) => r.method === "HEAD"),
    ).toBe(true);
    expect(requests.map((r) => r.table)).not.toContain("payment_receipts");
  });
  it("rejects unknown tab scopes", () =>
    expect(() => adminPaymentQuerySchema.parse({ view: "private" })).toThrow());
});
