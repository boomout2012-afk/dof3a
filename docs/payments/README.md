# Receipt payments

Students use `/billing`; authorized payment administrators use `/admin/payments`.
Administration has its own layout, separate from the student sidebar and subject
onboarding, while using the existing Dof3a login and payment-admin permissions.
Open `/admin/payments?section=settings` directly for the plan and bank accounts.
Section links preserve the selected view through login, refresh and browser history.
The monthly plan lasts 30 days. Accepted receipts grant premium immediately, with
the purchase marked as awaiting bank-statement reconciliation. A flag never
automatically revokes access. Revocation and restoration require an administrator
and a recorded reason.

## Setup and release

1. Install with `npm ci`. Copy `.env.example` to `.env.local` for development.
   Configure public Supabase variables and the **server-only** service-role key.
2. Apply `supabase/migrations/20260917130248_receipt_payments.sql`, followed by
   `20260918100437_usage_and_grading.sql`, to an isolated Supabase staging project first.
   These extend the existing Dof3a schema; they are not a standalone project schema.
3. Set `PAYMENT_GEMINI_API_KEY` to a key for a billing-enabled Gemini project and
   set `PAYMENT_GEMINI_BILLING_ENABLED=true` only after verifying that setup.
   If the dedicated key is absent, `GEMINI_API_KEY` is used. With extraction off or
   unavailable, evidence stays available for manual review; no receipt is
   automatically accepted. CSV and XLSX extraction is local to the server.
4. Provision the intended administrator using the trusted
   [administration setup](../admin/README.md). Current authorization requires an
   `owner` or `payments` role in `admin_memberships`; inserting a legacy
   `payment_admins` row alone does not grant access. Profile fields and browser
   requests cannot grant this role.
5. In administration, set the SDG price and premium chat, quiz and guide limits.
   Set actual owned receiving accounts; never copy recipients from sample images.
   Plans and banks are disabled by default. A plan and at least one bank must be
   enabled before new orders are offered.
6. Validate each bank independently as described below, then enable automatic
   acceptance/matching only for that bank. Manual review remains available.
7. Before production, verify sign-in, a synthetic receipt upload to private
   Storage, ownership restrictions, an admin correction, statement import,
   entitlement expiry, and quiz generation/completion against the staging DB.
8. Deploy the tested branch through a Vercel preview. Configure Preview and
   Production environment variables separately. Coordinate production migration
   003 and application promotion: it removes direct quiz writes and replaces
   usage/grading RPCs, so old application instances must not remain active during
   the switchover. Use a brief maintenance window. The plan can remain disabled
   while real bank validation is completed.

Migration 002 is a fresh migration; do not reapply an earlier draft over existing
payment tables. Reconcile any previously applied drafts with an additive migration.
Existing finished quizzes remain readable. Old unfinished quizzes without a
server generation reservation must be regenerated. New quiz grading uses durable
leases and checkpoints so retries resume the same quiz without another daily
charge or accepting substituted answers.

## What acceptance checks establish

Gemini transcribes the image; server rules decide whether its fields fit the
selected bank, validated template, receiving account, exact SDG amount and allowed
transfer time. References remain strings, including leading zeros and long O-Cash
IDs. A recognized reference format is a plausibility check; the system cannot
prove money arrived until the bank statement supports it.

Checks require an explicit success signal, unmasked destination identity, supported
currency evidence, valid date/time and no unresolved extraction issues. Bankak's
success icon and an account's SDG currency assumption require explicit adapter
configuration. Unknown or cropped templates need review. The local sample photos
were inspected as layout references only and are not committed or sent to Gemini.

Orders retain their price, receiving-account identity and limit snapshot.
A transfer may precede checkout: automatic checks accept a transfer timestamp up
to 72 hours before the receipt's original server-recorded upload initiation time.
Retries use that same immutable receipt timestamp, not the retry time. Both the
submission-relative and current-time checks allow at most five minutes of future
clock tolerance. The separate 24-hour checkout expiry still applies; an authorized
replacement gets its own upload window. Repeated image hashes, bank/reference
claims and parallel processing cannot issue duplicate grants.

### Transaction reference chronology

The database independently compares the receipt against **confirmed statement
imports for the same receiving account**, with validated reference mapping. Other
receipts and provisional subscriptions never supply trusted comparison records.
Current supported formats are 11 decimal digits for Bankak, 19 for O-Cash, and
12 for Fawri with a leading zero. Decimal ordering uses exact PostgreSQL numeric
values while reference identity and display retain the original strings.

Within the receipt's 72-hour lookback window, the nearest smaller reference must
not be later than the claimed transfer, and the nearest larger reference must
not be earlier. Either available neighbor can establish a bound; no usable
neighbors or exact match means manual review. Comparisons use minute precision.
An exact reference is checked across all confirmed history so an older credit
cannot be disguised with a recent date; its amount must also match. Reversals,
conflicting rows, alternate spellings of the same number, and credits already
matched to another order cannot supply an automatic acceptance bypass.

Conflicts immediately leave the order in `needs_review` without granting automatic
access. Missing or unsupported comparison evidence also requires review. The
administrator sees an Arabic explanation, submission time and available neighboring
references/dates. Students see their own transfer/upload dates and an explanation;
other transactions' details are omitted from their API response. A manual decision
still requires administrator authority and an audit reason. A passing chronology
check does not replace statement reconciliation or the other acceptance checks.

These changes require both the receipt chronology migration and its matching
application code. See the [18 September backend/database release record](../releases/2026-09-18-backend-database.md)
for verification and deployment status.

## Bank activation evidence

For BOK/Bankak, O-Cash and Fawri separately, provide paired receipt and statement
examples from the actual receiving account. Confirm reference equivalence,
destination/alias meaning, date order, posting delay, currency, fee treatment,
credit versus debit, and reversal representation. Include a duplicate, cropped
image, wrong recipient/amount, delayed credit and reversal in the acceptance run.
Keep the evidence description in the bank adapter configuration. No paired
statements were supplied with this implementation, so no bank is prevalidated.

## Daily statement workflow

Select the bank account, upload a CSV/XLSX/PDF, then compare all extracted rows and
the credit total with the original. Correct uncertain fields, set coverage times
in Sudan time, and mark completeness only when every transaction for that period
is present. Confirming runs reconciliation. Re-uploading the same file resumes
its existing import. Incomplete uploads can be retried without overwriting files.

The [CSV template](statement-template.csv) contains **synthetic examples only**.
Replace all example data. Canonical columns are `transaction_reference`, `amount`
(decimal pounds excluding fees), `currency`, `date`, `time`,
`destination_account`, `status`. Use `success` for incoming credits, `debit` for
outgoing money, and `reversal` only for actual reversals. Do not classify an
unsigned amount as a credit without bank evidence. `paid_at` with an explicit
timezone can replace date/time; `amount_minor` may replace amount.

Keep account and reference columns as text in spreadsheets. Safe integer cells
with a simple all-zero display format retain their displayed leading zeros.
Unsafe numeric IDs and formulas are rejected. Workbooks must have one nonempty
sheet; imports support up to 1,000 rows, 60 columns, 10 MiB compressed and 40 MiB
actually expanded. Split larger statements without creating coverage gaps. PDF
extraction always needs human comparison against pages and totals.

Automatic matching requires a validated shared bank reference, same receiving
account, amount and currency, and dates within 48 hours. Each bank credit settles
one purchase. Duplicates, conflicts and reversals are flagged. Missing-credit
flags require complete statement coverage of the transfer and the following
48 hours; adjacent or overlapping daily statements count together, gaps do not.
Missing or partial statements keep the payment awaiting evidence. Manual matching
and unmatching require a reason. Resolving flags never silently revokes a grant.

## Access and operations

Receipt and statement buckets are private. Files use immutable random paths and
short-lived signed access. Financial mutations run through restricted database
functions, with administrator authorization rechecked there. Audit events retain
the actor, reason and before/after state. Receipt contents, keys and banking
details are not written to application logs.

Review the admin queues, complete statement coverage, extraction failures and
Vercel errors daily. Keep a documented evidence-retention policy appropriate to
your operation; this release does not automatically delete evidence. To pause new
payments, disable the plan or a bank in settings. Existing grants remain intact.
For application rollback, keep financial data and migrations; do not drop payment
tables or restore the old client-writable quiz policies. Deploy a compatible fix
or keep affected generation/payment actions paused during recovery.

## Verification commands

```text
npm test
npm run lint
npm run build
npm run test:payments:db
node scripts/test-payment-chronology.mjs
node scripts/test-database-performance.mjs
node scripts/test-quiz-persistence.mjs
npm run test:payments:ui
```

Database tests create and remove a disposable database on a **local** PostgreSQL
server (default port 55439); remote URLs are refused. Browser smoke tests use
synthetic local auth/payment fixtures and Chrome, never production users or bank
images. Reports and screenshots go to ignored `.artifacts/payments-ui/`.

See the [database contract](database.md) for RPC parameters and invariants, and the
[backend/database release record](../releases/2026-09-18-backend-database.md) for
verification and deployment history.
