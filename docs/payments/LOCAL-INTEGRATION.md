# Local integration — 17 September 2026

Historical integration record. Migration 003 was applied and the reviewed changes
were deployed on 18 September; see the [release record](../releases/2026-09-18-collaborator-integration.md)
for current state and hosted migration mappings.

Merged `origin/feature/receipt-payments` at `ea34a0b` into the local student redesign.
The existing colors, responsive navigation, authentication design, and Dof3a logo
are preserved. Billing is linked from the dashboard and account navigation; payment
administration keeps its separate layout and uses the logo.

The user explicitly selected the incoming subscription limits. Server allowance
checks and quota displays are restored. Daily exhaustion links to billing, while
rapid-request throttling is handled separately. Quiz persistence and durable grading
use the incoming implementation. Four broken Arabic strings in its quiz page were
repaired. The earlier unlimited-study regression tests now cover subscription
allowance, exhaustion, unavailable verification, authentication and invalid input.

## Verification

- `npm test -- --maxWorkers=2`: all 338 tests in 18 files passed. The first default
  run timed out while loading ExcelJS; the bounded-worker run passed.
- `npm run test:payments:db`: passed against a disposable local PostgreSQL 16
  database, including 99 payment assertions, usage/grading assertions, concurrent
  reservations and expired grading leases. The database was removed by the test
  runner and the temporary server was stopped.
- `npm run build`: passed. The pre-existing chat-session effect dependency warning
  remains.
- Connected Supabase readiness was checked read-only: `payment_plans` is available;
  `quiz_generations` returned `PGRST205` (table absent from the API schema).

## Remaining environment setup

Migration `supabase/migrations/20260918100437_usage_and_grading.sql` still needs to be applied
to the connected database through the coordinated release process documented in
README.md. Until then, quiz generation and the new grading workflow cannot operate
against that database. Subscription allowance RPCs also need that migration.

The server-only service-role key is already configured locally. Receipt AI
extraction has not been enabled; manual review remains available. No live database
schema or financial settings were changed during this local integration. Nothing
was pushed or deployed.
