import "server-only";
import { createHash, randomUUID } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PaymentError, checkQuery, paymentRpc } from "@/lib/payments/server";
import { extractReceipt } from "@/lib/payments/extractor";
import { imageMime, validateReceipt } from "@/lib/payments/validation";
import type { AdminPaymentSummary, PaymentBankAccount, PaymentOrder, PaymentReceipt, PaymentSummary, SubscriptionGrant } from "@/lib/payments/types";
import type { AdminPaymentQuery, BankAdapterConfig, PaymentMatch, PaymentPage, PaymentPlan } from "@/lib/payments/types";
import { TEMPLATE_BY_BANK } from "@/lib/payments/validation";
import { adminPaymentQuerySchema } from "@/lib/payments/admin-query";
import { resolvePlanPrice } from "./pricing";

const RECEIPT_COLUMNS = "id,order_id,user_id,fields,reasons,status,created_at";

function planDto(plan: PaymentPlan | null, effective = true): PaymentPlan | null {
  if (!plan) return null;
  const offer = plan.offer_price_minor === undefined ? {} : {
    regular_price_minor: plan.price_minor, offer_price_minor: plan.offer_price_minor,
    offer_starts_at: plan.offer_starts_at, offer_ends_at: plan.offer_ends_at,
  };
  return { ...offer, id: plan.id, price_minor: effective ? resolvePlanPrice(plan).price : plan.price_minor, currency: plan.currency, duration_days: plan.duration_days,
    enabled: plan.enabled, limits: { chat: plan.limits?.chat || 0, quiz: plan.limits?.quiz || 0, guide: plan.limits?.guide || 0 } };
}
function accountDto(account: PaymentBankAccount): PaymentBankAccount {
  const length = { bok: 11, ocash: 19, fawri: 12 }[account.bank];
  const overrides: Partial<BankAdapterConfig> = account.adapter_config || {};
  return { id: account.id, bank: account.bank, display_name: account.display_name, account_number: account.account_number,
    aliases: account.aliases, enabled: account.enabled, auto_accept_enabled: account.auto_accept_enabled,
    adapter_config: { validated: false, version: TEMPLATE_BY_BANK[account.bank], referenceMinLength: length, referenceMaxLength: length,
      referenceType: "digits", dateOrder: "DMY", currencyPolicy: "explicit", allowSuccessIcon: false,
      sharedReferenceValidated: false, validationEvidence: "", ...overrides } };
}

function studentReceiptDto(receipt: PaymentReceipt): PaymentReceipt {
  const fields = receipt.fields;
  return { ...receipt, fields: fields ? {
    transaction_reference: fields.transaction_reference,
    destination_account: fields.destination_account,
    amount_minor: fields.amount_minor,
    currency: fields.currency,
    paid_at: fields.paid_at,
    status: fields.status,
  } : null };
}

export async function getPaymentSummary(db: SupabaseClient, userId: string, isAdmin: boolean): Promise<PaymentSummary> {
  const [plan, accounts, orders, grants, receipts] = await Promise.all([
    db.from("payment_plans").select("*").eq("id", "premium_monthly").maybeSingle(),
    db.from("payment_bank_accounts").select("*").eq("enabled", true).order("bank"),
    db.from("payment_orders").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(100),
    db.from("subscription_grants").select("*").eq("user_id", userId).order("accepted_at"),
    db.from("payment_receipts").select(RECEIPT_COLUMNS).eq("user_id", userId).order("created_at", { ascending: false }).limit(100),
  ]);
  [plan, accounts, orders, grants, receipts].forEach((result) => checkQuery(result.error));
  const now = Date.now();
  const active = (grants.data || []).filter((grant: SubscriptionGrant) => !grant.revoked_at && Date.parse(grant.starts_at) <= now && Date.parse(grant.expires_at) > now) as SubscriptionGrant[];
  const remaining = (grants.data || []).filter((grant: SubscriptionGrant) => !grant.revoked_at && Date.parse(grant.expires_at) > now) as SubscriptionGrant[];
  return {
    plan: planDto(plan.data),
    accounts: (accounts.data || []).map((account) => ({ ...accountDto(account), adapter_config: { ...accountDto(account).adapter_config, validationEvidence: "" } })),
    orders: orders.data || [], receipts: ((receipts.data || []) as unknown as PaymentReceipt[]).map(studentReceiptDto), isAdmin,
    subscription: { tier: active.length ? "premium" : "free", expires_at: active.length ? remaining.reduce((latest, grant) => grant.expires_at > latest ? grant.expires_at : latest, "") : null,
      provisional: active.some((grant) => (orders.data || []).find((order) => order.id === grant.order_id)?.reconciliation_status !== "matched"), grants: grants.data || [] },
  };
}

function pageMetadata(page: number, pageSize: number, total: number | null): PaymentPage {
  if (total === null) throw new PaymentError("payments_unavailable", 503);
  return { page, pageSize, total, hasNext: page * pageSize < total };
}

// Related evidence is scoped to the visible orders and read in batches so the
// PostgREST row cap cannot hide their receipts or make a grant appear absent.
async function relatedRows<T>(db: SupabaseClient, table: string, column: string, ids: string[], columns = "*"): Promise<T[]> {
  if (!ids.length) return [];
  const rows: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const result = await db.from(table).select(columns, { count: "exact" }).in(column, ids).order("id").range(offset, offset + 999);
    checkQuery(result.error);
    if (result.count === null) throw new PaymentError("payments_unavailable", 503);
    rows.push(...(result.data || []) as T[]);
    if (rows.length >= result.count) return rows;
    if (!result.data?.length) throw new PaymentError("payments_unavailable", 503);
  }
}

export async function getAdminPaymentSummary(db: SupabaseClient, query: AdminPaymentQuery = adminPaymentQuerySchema.parse({})): Promise<AdminPaymentSummary> {
  const { pageSize } = query;
  const includes = (...views: string[]) => !query.view || query.view === "all" || views.includes(query.view);
  const empty = { data: [], count: 0, error: null };
  const metricsNeeded = includes("orders", "statements");
  const statementPageSize = Math.min(pageSize, 5); // Each draft may contain up to 1,000 editable rows.
  let ordersQuery = db.from("payment_orders").select("*", { count: "exact" });
  if (["awaiting_statement", "matched", "flagged"].includes(query.orderStatus)) {
    ordersQuery = ordersQuery.eq("reconciliation_status", query.orderStatus);
    if (query.orderStatus === "awaiting_statement") ordersQuery = ordersQuery.eq("status", "accepted");
  } else if (query.orderStatus !== "all") ordersQuery = ordersQuery.eq("status", query.orderStatus);
  if (query.orderSearch) {
    ordersQuery = /^[A-F0-9]{8}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{12}$/.test(query.orderSearch)
      ? ordersQuery.or(`id.eq.${query.orderSearch},user_id.eq.${query.orderSearch}`)
      : ordersQuery.ilike("transaction_reference", `%${query.orderSearch}%`);
  }
  let statementsQuery = db.from("payment_statement_imports").select("*", { count: "exact" });
  if (query.statementStatus !== "all") statementsQuery = statementsQuery.eq("status", query.statementStatus);
  let transactionsQuery = db.from("payment_bank_transactions").select("*,payment_matches(order_id)", { count: "exact" });
  if (query.transactionStatus === "unclaimed") transactionsQuery = transactionsQuery.is("payment_matches", null).eq("reversed", false).eq("flags", "{}");
  if (query.transactionStatus === "reversal") transactionsQuery = transactionsQuery.eq("reversed", true);
  if (query.transactionAccountId) transactionsQuery = transactionsQuery.eq("account_id", query.transactionAccountId);
  if (query.transactionSearch) transactionsQuery = transactionsQuery.ilike("transaction_reference", `%${query.transactionSearch}%`);
  const countOrders = () => db.from("payment_orders").select("id", { count: "exact", head: true });
  const [plan, accounts, orders, statements, transactions, audit, awaitingCount, reviewCount, matchedCount, flaggedCount] = await Promise.all([
    includes("plans", "settings") ? db.from("payment_plans").select("*").eq("id", "premium_monthly").maybeSingle() : {data:null,error:null},
    includes("banks", "settings", "orders", "statements") ? db.from("payment_bank_accounts").select("*").order("bank") : empty,
    includes("orders") ? ordersQuery.order("created_at", { ascending: false }).order("id", { ascending: false }).range((query.orderPage - 1) * pageSize, query.orderPage * pageSize - 1) : empty,
    includes("statements") ? statementsQuery.order("created_at", { ascending: false }).order("id", { ascending: false }).range((query.statementPage - 1) * statementPageSize, query.statementPage * statementPageSize - 1) : empty,
    includes("orders", "statements") ? transactionsQuery.order("created_at", { ascending: false }).order("id", { ascending: false }).range((query.transactionPage - 1) * pageSize, query.transactionPage * pageSize - 1) : empty,
    includes("audit") ? db.from("payment_audit_events").select("*", { count: "exact" }).order("created_at", { ascending: false }).order("id", { ascending: false }).range((query.auditPage - 1) * pageSize, query.auditPage * pageSize - 1) : empty,
    metricsNeeded ? countOrders().eq("status", "accepted").eq("reconciliation_status", "awaiting_statement") : empty,
    metricsNeeded ? countOrders().eq("status", "needs_review") : empty,
    metricsNeeded ? countOrders().eq("reconciliation_status", "matched") : empty,
    metricsNeeded ? countOrders().eq("reconciliation_status", "flagged") : empty,
  ]);
  [plan, accounts, orders, statements, transactions, audit, awaitingCount, reviewCount, matchedCount, flaggedCount].forEach((result) => checkQuery(result.error));
  if ([awaitingCount, reviewCount, matchedCount, flaggedCount].some((result) => result.count === null)) throw new PaymentError("payments_unavailable", 503);
  const orderRows = orders.data || [];
  const orderIds = orderRows.map((order) => order.id);
  const transactionRows = transactions.data || [];
  const enabledAccounts = (includes("statements") ? accounts.data || [] : []).filter((account) => account.enabled);
  const [receipts, grants, orderMatches, transactionMatches, coverage] = await Promise.all([
    relatedRows<PaymentReceipt>(db, "payment_receipts", "order_id", orderIds, RECEIPT_COLUMNS),
    relatedRows<SubscriptionGrant>(db, "subscription_grants", "order_id", orderIds),
    relatedRows<PaymentMatch>(db, "payment_matches", "order_id", orderIds),
    relatedRows<PaymentMatch>(db, "payment_matches", "transaction_id", transactionRows.map((transaction) => transaction.id)),
    Promise.all(enabledAccounts.map((account) => db.from("payment_statement_imports").select("id").eq("account_id", account.id)
      .eq("status", "confirmed").eq("complete", true).gte("coverage_end", new Date(Date.now() - 48 * 3600000).toISOString()).limit(1))),
  ]);
  coverage.forEach((result) => checkQuery(result.error));
  return {
    plan: planDto(plan.data, false), accounts: (accounts.data || []).map(accountDto), orders: orderRows,
    receipts: receipts.sort((a, b) => (b.created_at || "").localeCompare(a.created_at || "") || b.id.localeCompare(a.id)),
    statements: (statements.data || []).map((statement) => ({ ...statement, issues: (statement.issues || []).map((issue: unknown) => typeof issue === "string" ? issue : JSON.stringify(issue)) })),
    transactions: transactionRows.map((transaction) => ({ ...transaction, status: transaction.reversed ? "reversal" : transaction.flags?.length ? "unknown" : "success" })),
    matches: Array.from(new Map([...orderMatches, ...transactionMatches].map((match) => [match.order_id, match])).values()),
    audit: (audit.data || []).map((event) => ({ ...event, action: event.event, data: { before: event.before_state, after: event.after_state } })), grants,
    metrics: {
      awaiting: awaitingCount.count!, review: reviewCount.count!, matched: matchedCount.count!, flagged: flaggedCount.count!,
      statementCoverageMissing: coverage.filter((result) => !result.data?.length).length,
    },
    pagination: {
      orders: pageMetadata(query.orderPage, pageSize, orders.count), statements: pageMetadata(query.statementPage, statementPageSize, statements.count),
      transactions: pageMetadata(query.transactionPage, pageSize, transactions.count), audit: pageMetadata(query.auditPage, pageSize, audit.count),
    },
  };
}

export async function ownedReceipt(db: SupabaseClient, receiptId: string, userId?: string): Promise<PaymentReceipt> {
  let query = db.from("payment_receipts").select("*").eq("id", receiptId);
  if (userId) query = query.eq("user_id", userId);
  const { data, error } = await query.maybeSingle(); checkQuery(error);
  if (!data) throw new PaymentError("not_found", 404);
  return data;
}

export async function signedUpload(db: SupabaseClient, bucket: string, path: string) {
  const { data, error } = await db.storage.from(bucket).createSignedUploadUrl(path, { upsert: false });
  checkQuery(error);
  if (!data?.token) throw new PaymentError("upload_unavailable", 503);
  return { bucket, path, token: data.token };
}

export async function startReceipt(db: SupabaseClient, userId: string, orderId: string, mimeType: string) {
  const receiptId = randomUUID();
  const path = `${userId}/${orderId}/${receiptId}.${mimeType === "image/png" ? "png" : "jpg"}`;
  await paymentRpc(db, "payment_start_receipt", { p_user_id: userId, p_order_id: orderId, p_receipt_id: receiptId, p_storage_path: path });
  return { receiptId, ...await signedUpload(db, "payment-receipts", path) };
}

export async function downloadEvidence(db: SupabaseClient, bucket: string, path: string, maxSize: number) {
  const { data, error } = await db.storage.from(bucket).download(path);
  if (error || !data) throw new PaymentError("upload_not_found", 409, "لم يكتمل رفع الملف. أعد الرفع ثم حاول مجدداً.");
  if (!data.size || data.size > maxSize) throw new PaymentError("invalid_file_size", 413);
  return Buffer.from(await data.arrayBuffer());
}

export async function processReceipt(db: SupabaseClient, userId: string, receiptId: string) {
  const existing = await ownedReceipt(db, receiptId, userId);
  const claimed = await paymentRpc<PaymentReceipt & { claimed: boolean }>(db, "payment_claim_receipt", { p_user_id: userId, p_receipt_id: receiptId });
  if (!claimed.claimed) {
    const { data, error } = await db.from("payment_orders").select("*").eq("id", existing.order_id).eq("user_id", userId).single(); checkQuery(error);
    return { order: data };
  }
  const started = Date.now();
  try {
    const bytes = await downloadEvidence(db, "payment-receipts", claimed.storage_path, 5 * 1024 * 1024);
    const mime = imageMime(bytes);
    if (!mime) throw new PaymentError("invalid_receipt_image");
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    await paymentRpc(db, "payment_record_receipt_hash", { p_receipt_id: receiptId, p_lease_token: claimed.lease_token, p_sha256: sha256 });
    const orderResult = await db.from("payment_orders").select("*").eq("id", claimed.order_id).eq("user_id", userId).single();
    checkQuery(orderResult.error);
    const order = orderResult.data as PaymentOrder;
    const accountQuery = await db.from("payment_bank_accounts").select("*").eq("id", order.account_id).single(); checkQuery(accountQuery.error);
    const evidence = await extractReceipt(bytes, mime);
    const decision = validateReceipt(evidence, order, accountQuery.data as PaymentBankAccount, new Date(), new Date(claimed.created_at));
    const result = await paymentRpc<PaymentOrder>(db, "payment_finish_receipt", {
      p_receipt_id: receiptId, p_lease_token: claimed.lease_token,
      p_fields: { ...decision.fields, bank: order.snapshot.bank, evidence, rules_version: evidence.template, processing_ms: Date.now() - started },
      p_reasons: decision.reasons, p_sha256: sha256, p_accept: decision.accept,
    });
    console.info("[payments] receipt_processed", { duration_ms: Date.now() - started, accepted: result.status === "accepted" });
    return { order: result };
  } catch (error) {
    const reason = error instanceof PaymentError ? error.code : error instanceof Error && error.message === "paid_extraction_not_configured" ? "paid_extraction_not_configured" : "extraction_failed";
    await paymentRpc(db, "payment_receipt_error", { p_receipt_id: receiptId, p_lease_token: claimed.lease_token, p_reason: reason });
    throw new PaymentError(reason, 503, "لم نتمكن من قراءة الإيصال الآن. يمكنك إعادة المحاولة أو انتظار المراجعة.");
  }
}

export async function evidenceUrl(db: SupabaseClient, id: string, kind: "receipt" | "statement", userId?: string) {
  let path: string;
  if (kind === "receipt") path = (await ownedReceipt(db, id, userId)).storage_path;
  else {
    const { data, error } = await db.from("payment_statement_imports").select("storage_path").eq("id", id).maybeSingle(); checkQuery(error);
    if (!data) throw new PaymentError("not_found", 404);
    path = data.storage_path;
  }
  const { data, error } = await db.storage.from(kind === "receipt" ? "payment-receipts" : "payment-statements").createSignedUrl(path, 120);
  checkQuery(error);
  if (!data?.signedUrl) throw new PaymentError("file_unavailable", 503);
  return { url: data.signedUrl };
}
