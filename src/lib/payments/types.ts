export type Bank = "bok" | "ocash" | "fawri";
export type PaymentLimits = { chat: number; quiz: number; guide: number };
export interface PaymentPlan {
  id: string; price_minor: number | null; currency: "SDG"; duration_days: number;
  limits: PaymentLimits; enabled: boolean;
  regular_price_minor?: number | null;
  offer_price_minor?: number | null;
  offer_starts_at?: string | null;
  offer_ends_at?: string | null;
}
export interface BankAdapterConfig {
  validated: boolean;
  version: string;
  referenceMinLength: number;
  referenceMaxLength: number;
  referenceType: "digits" | "alphanumeric";
  dateOrder: "DMY" | "MDY";
  currencyPolicy: "explicit" | "account_sdg";
  allowSuccessIcon: boolean;
  sharedReferenceValidated: boolean;
  validationEvidence: string;
}
export interface PaymentBankAccount {
  id: string; bank: Bank; display_name: string; account_number: string;
  aliases: string[]; enabled: boolean; auto_accept_enabled: boolean;
  adapter_config: BankAdapterConfig;
}
export interface OrderSnapshot {
  price_minor: number; currency: "SDG"; duration_days: number; limits: PaymentLimits;
  bank: Bank; account_number: string; aliases: string[]; display_name?: string;
}
export type OrderStatus = "awaiting_receipt" | "processing" | "accepted" | "needs_review" | "rejected";
export type ReconciliationStatus = "awaiting_statement" | "matched" | "flagged";
export interface PaymentOrder {
  /** null after the student deleted their account. */
  id: string; user_id: string | null; account_id: string; plan_id: string; snapshot: OrderSnapshot;
  created_at: string; expires_at: string; status: OrderStatus;
  replacement_expires_at?: string | null;
  reconciliation_status: ReconciliationStatus; flags: string[];
  transaction_reference: string | null; amount_minor: number | null;
  paid_at: string | null; accepted_at: string | null;
}
export interface PaymentFields {
  transaction_reference: string | null; amount_minor: number | null;
  currency: string | null; paid_at: string | null; destination_account: string | null;
  status: "success" | "failure" | "pending" | "unknown" | "debit" | "reversal";
}
export interface ReferenceChronology {
  status: "consistent" | "needs_review";
  reason: string | null;
  lower: { reference: string; paid_at: string } | null;
  higher: { reference: string; paid_at: string } | null;
  equal: { reference: string; paid_at: string } | null;
  submitted_at: string;
}
export interface PaymentReceipt {
  id: string; order_id: string; user_id: string | null; storage_path: string;
  sha256: string | null; fields: (PaymentFields & { reference_chronology?: ReferenceChronology }) | null; reasons: string[];
  status: string; created_at: string; lease_token?: string; lease_until?: string;
}
export interface SubscriptionGrant {
  id: string; order_id: string; user_id: string | null; accepted_at: string;
  starts_at: string; expires_at: string; revoked_at: string | null; limits: PaymentLimits;
}
export interface SubscriptionStatus {
  tier: "free" | "premium"; expires_at: string | null; provisional: boolean;
  grants: SubscriptionGrant[];
}
export interface StatementRow {
  transaction_reference: string; amount_minor: number; currency: string;
  paid_at: string; destination_account: string;
  status: "success" | "debit" | "reversal" | "unknown";
}
export interface PaymentStatement {
  id: string; account_id: string; storage_path: string; sha256: string;
  status: string; rows: StatementRow[]; coverage_start: string | null;
  coverage_end: string | null; complete: boolean; created_at: string;
  issues?: string[]; error?: string | null;
}
export interface BankTransaction extends StatementRow {
  id: string; account_id: string; statement_id: string;
}
export interface PaymentMatch {
  order_id: string; transaction_id: string; created_at?: string;
}
export interface PaymentAuditEvent {
  id: string; action: string; actor_id: string | null; reason: string | null;
  created_at: string; order_id?: string | null; data?: Record<string, unknown>;
}
export interface PaymentSummary {
  plan: PaymentPlan | null; accounts: PaymentBankAccount[]; orders: PaymentOrder[];
  subscription: SubscriptionStatus; isAdmin: boolean; receipts: PaymentReceipt[];
}
export interface AdminPaymentSummary {
  pagination?: Record<"orders" | "statements" | "transactions" | "audit", PaymentPage>;
  grants?: SubscriptionGrant[];
  plan: PaymentPlan | null; accounts: PaymentBankAccount[]; orders: PaymentOrder[];
  receipts: PaymentReceipt[]; statements: PaymentStatement[]; transactions: BankTransaction[];
  matches: PaymentMatch[]; audit: PaymentAuditEvent[]; metrics: Record<string, number>;
}
export interface PaymentPage { page: number; pageSize: number; total: number; hasNext: boolean }
export interface AdminPaymentQuery {
  view?: "all" | "orders" | "statements" | "audit" | "plans" | "banks" | "settings";
  orderPage: number; statementPage: number; transactionPage: number; auditPage: number; pageSize: number;
  orderStatus: "all" | OrderStatus | ReconciliationStatus;
  orderSearch: string;
  statementStatus: "all" | "uploaded" | "preview" | "confirmed";
  transactionStatus: "all" | "unclaimed" | "reversal";
  transactionSearch: string; transactionAccountId?: string;
}
export interface SignedPaymentUpload {
  receiptId?: string; statementId?: string; path: string; token: string; bucket: string;
}
