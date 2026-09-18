# Backend and database follow-up — 18 September 2026

Status: database migrations applied and verified; reviewed application promoted
to production at https://dof3a.vercel.app.

## Database history and performance

The live migration history now contains the nine canonical baseline versions.
Three historical SQL files were recovered from stored statements, four local
files were renamed to their recorded versions, and two verified-but-unrecorded
changes were inserted into history without executing their schema SQL. Existing
history and application data were preserved. An initial ANSI-decoded Windows
transport failed its source fingerprint and rolled back; explicit UTF-8 succeeded.
See the [history runbook](../database-migration-history.md).

The CLI is now authenticated and linked. `migration list` matches all nine baseline
versions. Four new additive migrations have now been applied through the CLI:

| Migration | Purpose | Live status |
|---|---|---|
| `20260918102332_optimize_owner_policies_and_usage_indexes.sql` | Cache identity checks in 21 owner policies; remove three redundant standalone indexes only when equivalent unique indexes remain | Applied |
| `20260918103021_enforce_receipt_reference_chronology.sql` | Enforce receipt age and trusted reference chronology inside the acceptance transaction | Applied |
| `20260918104313_persist_generated_quiz_atomically.sql` | Persist each generated quiz and all its questions in one transaction | Applied |
| `20260918105050_restrict_receipt_chronology_fields.sql` | Prevent direct student REST reads of internal statement-reference metadata | Applied |

The final CLI dry run reports the remote database is up to date, with 13 recorded
versions and no pending SQL. Live catalog checks confirm no uncached owner policies
or targeted redundant indexes remain. Student receipt-field reads and quiz
persistence execution are denied; the server retains both permissions.

The policy changes preserve ownership predicates, roles and commands. Index removal
guards preserve constraints, uniqueness, quota upserts and replica/cluster indexes.
No payment, student, subscription or quota records are deleted by this maintenance.

## Payment behavior

Transfers may occur before checkout and remain eligible when paid within 72 hours
before the receipt's immutable server upload timestamp. Retries cannot extend that interval; checkout expiry and
the five-minute future-time tolerance still apply. The database compares exact
decimal reference strings against confirmed statement credits for the same
receiving account, including the nearest lower/higher references in that window.
Exact references also inspect older confirmed history. Missing evidence, chronology
conflicts, unsafe rows or reused credits require review instead of automatic access.

Arabic review explanations and submission/transfer dates are visible in the UI.
Only administrators receive neighboring transaction details. Existing amount,
recipient, currency, template, duplicate and audited manual-decision checks remain.
The [payment guide](../payments/README.md#transaction-reference-chronology) explains
the precise acceptance and reconciliation limits.

## Atomic quiz persistence

Generation uses one provider request constrained by the native JSON schema, then
Zod checks 1–20 questions and the answer requirements for each type. Empty,
malformed or oversized output fails before persistence. The authenticated route
uses the existing metered reservation and reports success only when the RPC
returns that exact quiz ID; a failure does not trigger another AI/quota attempt.

The new service-only RPC locks the existing owner-specific quota reservation and
saves the quiz and its questions together. It rejects invalid question batches,
used reservations and existing quiz IDs, and derives question scores in the
database. A question insert failure rolls back the new quiz too, while preserving
the original quota reservation. The migration itself changes only the function
and its grants; it does not rewrite existing quizzes. Deploy the matching route
after the function exists.

An independent read-only review found no blocking issue. The disposable SQL
regression passed all four question types, score authority, RPC permissions,
reservation ownership, invalid input, repeated migration application and a real
question-ID collision proving there are no partial quiz rows.

## Credentials and release checks

The exposed Google OAuth refresh token used for curriculum Drive ingestion was
revoked through Google's official OAuth revocation endpoint (HTTP 200). Future
Drive ingestion needs fresh consent. The Gemini API key was not found in the
reviewed history and was not changed. Modern Supabase keys passed Auth and service
REST preflight requests (HTTP 200). The new keys are saved in configured Vercel
Production and branch-preview environments and local settings. After staged
verification and promotion, legacy API keys were disabled and the previously-used
HS256 signing key was revoked. The current ES256 signing key was left unchanged.
Retirement tests return HTTP 401 for the old anon key, the old service API key,
and the old service JWT paired with the modern publishable key. The modern Auth
and service REST checks still return HTTP 200. This final bearer-header check
caught the remaining access path that API-key disabling alone did not close.
No credential values are recorded here.

- The one-time history repair passed 11 disposable PostgreSQL checks before its
  guarded live execution.
- Browser verification passed 41 checks with synthetic local services, zero
  application errors and zero external requests. A 320px clipping defect in long
  reference/date rows was fixed and covered by a containment regression check.
- The final unit run passed 499/499 tests, and lint passed. A real Gemini generation
  smoke check passed without database writes; runtime validation retains the
  1–20-question bounds after unsupported provider-schema array bounds were removed.
- Local and Vercel production builds passed. Database checks passed the existing
  99-payment/admin/usage/trigger suite, 109 chronology assertions, policy isolation
  and query-plan checks, atomic quiz persistence, and nine direct usage-RPC guards.

## Remaining advisor notices

The post-migration performance advisor has no warnings; 11 unindexed foreign keys
and 11 unused indexes are informational candidates to revisit with real traffic.
The ten tables with RLS and no client policy are intentionally server-only. Three
authenticated SECURITY DEFINER usage RPCs are intentional: all reject missing or
different-user authentication, deny anonymous execution, and retain empty search
paths. Independent live inspection and disposable tests verified those guards.
See Supabase's [function-execution advisory](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable).

[Leaked-password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)
remains disabled: Supabase restricts it to Pro and above, and this project is on
Free. No paid upgrade or account-password reset was performed.

## Recovery

Application rollback after retiring legacy keys must rebuild the selected source
with the current environment values. Do not promote an old deployment containing
retired credentials. Database fixes use forward migrations; preserve payment and
quiz records, and do not erase applied migration history to undo application code.

The reviewed application source is commit `9997114`; deployment
`dpl_6iotajUjVZ5CRxcQApUMBTGYF5Lu` was built with the new keys, passed 22 staged
browser checks and 18 read-only API checks, and was promoted to the public domain.
The initial unsynchronized browser run reported React hydration errors during
rapid navigation; isolated account/resize checks and the full settled-navigation
run were clean. The smoke harness now waits for hydration before the next page,
screenshot or resize; no application source change or error suppression was used.
Public production checks passed all 15 routes, including expected anonymous 401s.
After credential retirement, the real production owner/student browser smoke also
passed 22 checks and 18 API reads with zero browser errors, HTTP 5xx or unintended
writes. The reviewed commits were merged and pushed to main as `3047351`.

Browser evidence is in ignored `.artifacts/payments-ui/` and
`.artifacts/collaborator-live/`. Fixture tests used synthetic records; live checks
performed login, reads and local logout only. Checkout remains disabled, with no
enabled bank accounts, pending the existing bank/provider activation requirements.
