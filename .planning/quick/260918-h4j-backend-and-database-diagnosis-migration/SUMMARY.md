# Backend, database and credential follow-up

Status: database and reviewed application changes released; main synchronization
and final production verification in progress.

## Completed

- Reconciled the nine baseline migration versions with live Supabase history.
  Recovered three stored historical migrations, renamed four matching local files,
  and recorded two already-applied schema changes with guarded history-only INSERTs.
  The source fingerprint rejected an ANSI transport attempt without changes; UTF-8
  transport succeeded. CLI migration listing now matches the nine baseline files.
- Applied four additive migrations through the authenticated CLI. The final
  `supabase db push --dry-run` reports no pending migrations; all 13 local versions
  are recorded remotely and no historical CREATE statements were rerun.
- Implemented the 72-hour receipt window relative to immutable server submission
  time, independent database chronology checks against confirmed bank statements,
  Arabic review reasons and administrator-only neighboring transaction evidence.
- Passed 41 isolated browser checks, including student/admin navigation, receipt
  processing, review actions, accessibility and long-reference mobile containment.
- Implemented the service-only atomic quiz persistence function. Independent SQL
  review found no blocker; disposable database tests confirmed ownership and input
  enforcement, server-defined scores and rollback of the quiz after a question
  insert failure without deleting the quota reservation. The matching route checks
  native-schema model output with Zod and verifies the exact returned quiz ID.
- Revoked the exposed Google OAuth refresh token used for curriculum Drive
  ingestion (HTTP 200); future ingestion needs fresh consent. Gemini's API key
  was unchanged. Modern Supabase key Auth and service REST preflights succeeded
  (HTTP 200), and the new keys are saved in configured Vercel Production/branch
  Preview environments and local settings.
- Final unit suite passed 499/499 tests and lint passed. A real Gemini generation
  smoke check passed without database writes; Zod retains the 1–20-question bound.
- Local and staged Vercel production builds passed. Live catalog checks confirm
  all 21 owner policies are cached, the three redundant indexes are gone, and
  student access to internal receipt fields and quiz persistence is denied.
- Passed 109 chronology SQL assertions, atomic quiz failure/rollback checks,
  existing payment/admin/usage/trigger suites, and nine direct usage-RPC guards.
  Disposable PostgreSQL was stopped after verification.
- Promoted reviewed deployment `dpl_6iotajUjVZ5CRxcQApUMBTGYF5Lu` after 22 settled
  browser checks and 18 read-only API requests passed without browser/server errors.
  The initial hydration errors did not recur after synchronizing the test with
  page hydration; isolated local/production checks found no source defect.
- Disabled legacy Supabase API keys and revoked the previously-used HS256 key,
  retaining the current ES256 key. All three legacy authorization variants return
  401, while modern Auth/service requests return 200. Google revocation is complete.
- Public production verification passed 15 routes with expected 200/401 responses.

## Pending

- Merge the reviewed commits into main and verify the resulting production build.
- Finish the production owner/student smoke after retiring old credentials.

Detailed behavior and release evidence:
[`docs/releases/2026-09-18-backend-database.md`](../../../../docs/releases/2026-09-18-backend-database.md).
No secret values, real receipts or private bank records are committed.
