# Payment database contract

The foundation is `supabase/migrations/20260917130248_receipt_payments.sql`.
Later additive migrations harden administrator authority, enforce receipt-reference
chronology, and restrict access to extracted evidence. See the
[migration history](../database-migration-history.md) for the complete order.

The server authenticates the caller before invoking an RPC with the service-role
client. Public payment RPCs revoke execution from PUBLIC/anon/authenticated;
internal helpers also revoke direct service-role execution. Administrator RPCs
require an `owner` or `payments` role in `admin_memberships`; a stale legacy
`payment_admins` row cannot retain access. Financial tables permit only selected
owner reads and no student writes. Authenticated clients cannot read the receipt
`fields` column, which contains private statement comparison evidence. Server
responses use a selected DTO and omit lease tokens and other customers' evidence.

## Tables and RPCs

Payment tables: `payment_admins` (legacy), `payment_plans`, `payment_bank_accounts`, `payment_orders`, `payment_receipts`, `subscription_grants`, `payment_statement_imports`, `payment_bank_transactions`, `payment_matches`, `payment_audit_events`. Administrator authority comes from the separate `admin_memberships` table.

All listed RPCs return jsonb. Parameters are exact PostgREST named arguments:

- `payment_create_order(p_user_id uuid, p_account_id uuid)` → order row; premium_monthly snapshot, 24h expiration.
- `payment_start_receipt(p_user_id uuid,p_order_id uuid,p_receipt_id uuid,p_storage_path text)` → receipt row. Reserve before signed upload; retrying the same ID is idempotent. Upload deadline is `replacement_expires_at` when an administrator requested replacement evidence, otherwise the original `expires_at`.
- `payment_claim_receipt(p_user_id uuid,p_receipt_id uuid)` → receipt row plus `claimed:true`, or `{claimed:false}`. Five-minute lease, maximum three processing attempts.
- `payment_record_receipt_hash(p_receipt_id uuid,p_lease_token uuid,p_sha256 text)` → receipt row. Persist the verified uploaded image hash before calling Gemini, so manual approval remains possible during extraction outages. Only the current lease may write; a recorded hash cannot change.
- `payment_finish_receipt(p_receipt_id uuid,p_lease_token uuid,p_fields jsonb,p_reasons text[],p_sha256 text,p_accept boolean)` → order row. Only a current lease can finish; any previously recorded hash must match. The database computes and overwrites reference-chronology evidence before acceptance. Duplicate, financial, or chronology validation failures become needs_review.
- `payment_receipt_error(p_receipt_id uuid,p_lease_token uuid,p_reason text)` → order row. Generic lowercase underscore reason, current lease only; releases for another claim until three attempts, then manual review.
- `payment_review(p_actor_id uuid,p_order_id uuid,p_action text,p_reason text,p_fields jsonb default null)` → order row. Actions `approve`, `reject`, `request_evidence`, `revoke`, `restore`. Corrected fields are a full canonical field object (or null to use latest receipt). `request_evidence` opens a fresh 24-hour replacement upload period and invalidates earlier processing leases. Manual approval can review older transfers with an audit reason; financial and duplicate checks still apply.
- `payment_configure(p_actor_id uuid,p_kind text,p_data jsonb)` → row. kind `plan` or `account`. Full replacement of mutable settings; account accepts optional `id` for creation. Never configures admin membership.
- `payment_start_statement(p_actor_id uuid,p_account_id uuid,p_statement_id uuid,p_storage_path text,p_sha256 text)` → import row; SHA deduplicated per account.
- `payment_preview_statement(p_actor_id uuid,p_statement_id uuid,p_rows jsonb,p_issues text[],p_sha256 text)` → import row with `status=preview`, parsed rows and issues. Verifies declared hash and refuses confirmed imports. Statement lifecycle is `uploaded → preview → confirmed`; a privileged administrator may also enter reviewed rows manually.
- `payment_statement_error(p_actor_id uuid,p_statement_id uuid,p_error text)` → import row with generic lowercase underscore error code. Never alters confirmed imports.
- `statement_confirm(p_actor_id uuid,p_statement_id uuid,p_rows jsonb,p_coverage_start timestamptz,p_coverage_end timestamptz,p_complete boolean)` → `{statement, imported, issues}`. Rows are admin-reviewed canonical JSON. Repeat confirmation is idempotent. At most 10,000 rows.
- `payment_match(p_actor_id uuid,p_order_id uuid,p_transaction_id uuid,p_reason text)` → match row. Explicit manual matching may bridge differing references; account, amount and currency must still match. Does not approve/grant a pending order.
- `payment_unmatch(p_actor_id uuid,p_order_id uuid,p_reason text)` → order row, with durable audit of removed match.
- `payment_reconcile(p_actor_id uuid,p_account_id uuid)` → `{matched, flagged, awaiting}`. Automatic matching requires account adapter_config.sharedReferenceValidated=true.

## Canonical values

Receipt fields: `transaction_reference` string, `amount_minor` positive integer, `currency` SDG, `paid_at` ISO timestamp with timezone, `destination_account` string, `status` success; optional `bank` must match the snapshot bank. Amounts are integer minor units (100 per SDG). Reference normalization converts Arabic/Persian digits and ASCII uppercase, removes whitespace, preserves punctuation and leading zeros. Destination normalization additionally removes hyphens. Receipt validation remains in the server adapter; DB repeats core financial checks.

Statement rows: same fields; `status` success, debit or reversal. Incoming success/reversal rows require `destination_account` matching the selected receiving account or aliases. Genuine outgoing debit rows remain in the reviewed raw rows but create no incoming bank transaction and do not invalidate complete incoming coverage; their destination may be another account. Unknown movement types and invalid incoming rows become issues and downgrade complete coverage. Unsupported/missing incoming references are never guessed. The administrator confirms bank/account and coverage after reviewing extraction. A statement reference must identify a stable transaction within that receiving account; conflicting repeated references are flagged and cannot settle automatically.

Account config fields: bank `bok|ocash|fawri`, display_name, account_number, aliases string[], enabled, auto_accept_enabled, adapter_config object. Auto acceptance also requires adapter_config.validated=true, nonempty validationEvidence and bank-specific version bankak-ar-v1/ocash-en-v1/fawri-ar-v1. Configuring sharedReferenceValidated is an admin assertion based on paired samples, not an inference from a receipt. Price must be configured with positive integer `price_minor`, limits `{chat,quiz,guide}` positive integers, currency SDG and duration_days 30 before enabling plan.

Errors use SQLSTATE P0001 with stable messages: not_found, forbidden, invalid_input, checkout_unavailable, order_expired, order_closed, rate_limited, lease_expired, invalid_action, already_matched, transaction_conflict, statement_hash_mismatch, account_identity_in_use, duplicate_receiving_account. Unexpected database failures propagate; server must fail closed.

## Invariants

- Reference claims are the accepted order's unique `(bank, destination_identity, transaction_reference)`; accepted receipt hashes are also unique. Revocation retains both reservations. Configuration changes cannot rewrite order snapshots.
- Replacement evidence never rewrites the order's original `created_at` or `expires_at`. The upload deadline is the active original or replacement window. Automatic acceptance permits transfers from 72 hours before that receipt's immutable `created_at`, with at most five minutes of future tolerance relative to submission and processing time. A transfer can precede checkout; retries cannot move the receipt timestamp. Older transfers remain available for explicit manual review.
- Automatic acceptance requires trusted confirmed statement evidence from the same account and validated shared reference mapping. Supported numeric formats are 11 digits for BOK, 19 for O-Cash, and 12 beginning with zero for Fawri. Nearest smaller/larger references are drawn from the 72-hour window and compared at minute precision. Exact references are checked across all confirmed history and must agree on date and amount. Missing evidence, numeric ambiguity, reversals, conflicts, and a credit already matched to another order require review. Raw receipts and provisional subscriptions never supply trusted comparison records.
- Per-user advisory locks serialize order/start quotas and grant recalculation. Each order has one grant. Renewals start after remaining grants; revoke/restore recomputes from original acceptance times, so restore does not create a fresh period.
- Reconciliation never writes grants. One transaction settles one order; one order has one match. A reversal/conflicting statement flags a matched order without changing premium.
- Automatic matching requires an exact validated shared reference, receiving account, amount and currency, with bank posting time within 48 hours of the claimed transfer. Dates outside that tolerance produce `statement_date_mismatch`; administrators may review explicit manual matching separately.
- Incomplete/missing coverage is awaiting_statement. Missing credit requires elapsed 48-hour posting allowance and the union of complete confirmed statement ranges covering the whole interval from `paid_at` through `paid_at + 48 hours`. Adjacent or overlapping daily statements combine; any uncovered gap remains awaiting. PostgreSQL `range_agg` provides the union; a partial account/coverage index limits the search to complete imports.
- Private evidence buckets have a restrictive client-deny policy overriding existing broad storage policies. Use server-generated signed uploads, validated object paths and server-authorized downloads. Receipts max 5 MiB JPEG/PNG; statements max 10 MiB CSV/XLSX/PDF.
- Seed accounts and plan are disabled with empty receiving identifiers. A trusted operator provisions administrator membership through the [administration setup](../admin/README.md); browser/profile metadata cannot assign it.

## Verification

`node scripts/test-payments-db.mjs` connects only to a local PostgreSQL host
(default localhost port 55439), creates a uniquely named disposable database, and
tests the payment foundation, usage/grading, administrator authority, and trigger
permissions. It covers duplicate reference/image races, same-user renewals,
replacement evidence, pre-extraction hash integrity, statement previews, outgoing
debits, coverage gaps, and quota/grading concurrency. The generated database is
removed even on failure. Set `PAYMENT_TEST_DATABASE_URL` to another local
administrative connection if needed.

`node scripts/test-payment-chronology.mjs` adds the current rolling-window,
trusted-reference, duplicate-credit, privacy, and manual-review regressions.
`node scripts/test-database-performance.mjs` checks policy/index optimizations.
These suites use disposable local databases; they do not mutate production.

The foundation migration is not a repeatable upgrade script. Existing tables must
not be recreated; reconcile migration history and use additive migrations instead.
Follow the [release record](../releases/2026-09-18-backend-database.md) and
[migration runbook](../database-migration-history.md) for already-applied changes.
Leave bank auto acceptance disabled until paired references are validated, and
verify private signed uploads/downloads on the deployed Storage service. Account
identity changes after use require a new receiving-account record.
