# Supabase advisor and database maintenance — 18 September 2026

Status: four migrations applied, maintenance completed, and live checks passed.
The database still emits managed `supautils` configuration warnings. Those have
not been resolved, and an available database image upgrade has not been started.
The earlier application checks did not establish that every database warning was
clear; this report records the wider inspection and its remaining limits.

## Applied changes

| Migration | Result |
|---|---|
| `20260918170931_isolate_authenticated_usage_implementations.sql` | Moves three guarded usage implementations to `app_private`; preserves their OIDs, owners, bodies and authorization checks; exposes compatible `SECURITY INVOKER` wrappers in `public` |
| `20260918171045_index_remaining_foreign_keys.sql` | Adds 12 full B-tree indexes covering the remaining foreign keys, including revoked subscription grants excluded from the existing partial index |
| `20260918174116_enforce_server_only_table_policies.sql` | Adds explicit restrictive client-denial policies to ten server-only tables, preserving backend access |
| `20260918174245_remove_redundant_progress_user_index.sql` | Removes one redundant index while preserving the unique index that covers its user lookups and foreign-key checks |

The Data API exposes only `public` and `graphql_public`. The private usage
implementations retain the execution grants needed by the wrappers and their
existing caller checks. Direct Data API access to `app_private` is rejected.
No public privileged function remains executable by ordinary users. This resolves
the three [authenticated SECURITY DEFINER advisories](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)
without removing quota enforcement or changing RPC response contracts.

The new indexes support parent-row foreign-key checks and selective lookups.
The catalog audit also caught `subscription_grants.user_id`, whose partial index
did not cover every referencing row. The foreign-key migration preserves existing
indexes and constraints; the separate follow-up removes only the proven redundant
progress index described below.
See Supabase's [foreign-key index guidance](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys).

The invalid managed storage index `storage.idx_objects_bucket_id_name_lower` was
rebuilt with standalone `REINDEX INDEX CONCURRENTLY`. Its definition and owner were
preserved; storage contained zero rows before and after. All 27 public tables were
analyzed, and 15 tables received routine `VACUUM ANALYZE`. No `VACUUM FULL` ran.

The CLI applied all four migrations. All **17 local migration versions match the
hosted history**, and the final dry run returned `Remote database is up to date.`
See the [migration history runbook](../database-migration-history.md).

## Final live checks

Snapshot: **18 September 2026, 17:50:51 UTC**. These measurements describe that
check, rather than a guarantee about later workload or response times.

Run [`scripts/database-health.sql`](../../scripts/database-health.sql) as the
project's `postgres` role in the SQL Editor to repeat this read-only metadata
snapshot alongside fresh Security and Performance Advisor checks.

| Check | Result |
|---|---:|
| Connections / configured maximum | 9 / 60 |
| Database cache hit ratio | 99.50% |
| Recorded deadlocks | 0 |
| Invalid indexes / blocking sessions | 0 / 0 |
| Idle transactions older than 60 seconds | 0 |
| Public tables without RLS | 0 |
| Foreign keys missing full index coverage | 0 |
| Public tables missing statistics | 0 |
| Public SECURITY DEFINER functions executable by ordinary users | 0 |
| Estimated dead rows | 0 |

| Advisor | Errors | Warnings | Informational findings |
|---|---:|---:|---|
| Security | 0 | 1 | 0; all ten server-only tables now have explicit restrictive client-denial policies |
| Performance | 0 | 0 | 22 retained unused indexes with distinct lookup or foreign-key coverage |

The security warning is disabled leaked-password protection, which requires Pro
or above. The project remains on Free. No paid upgrade or password reset occurred.
See [Supabase password security](https://supabase.com/docs/guides/auth/password-security).
Unused-index notices are not evidence that integrity-supporting indexes should be
removed; the new indexes have little production history, and existing useful
indexes were retained.

## Informational findings follow-up

The ten server-only tables now express their access boundary with an explicit
restrictive policy: `FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)`.
This preserves current denial and also blocks an accidental future permissive
policy from exposing these tables. Authorized backend access continues through
the existing service role or guarded owner-executed functions. Intentionally
introducing direct client access later requires reviewing and changing this deny
policy, not merely adding an allow policy. PostgreSQL documents the combination
of restrictive and permissive policies in [CREATE POLICY](https://www.postgresql.org/docs/17/sql-createpolicy.html).

The affected tables are `admin_audit_events`, `admin_memberships`, `payment_admins`,
`payment_audit_events`, `payment_bank_accounts`, `payment_bank_transactions`,
`payment_matches`, `payment_plans`, `payment_statement_imports`, and `quiz_generations`.

The index audit found one redundant index, `idx_subject_progress_user_id`:
the valid full unique index `subject_progress_user_id_subject_id_key (user_id,
subject_id)` already covers its leading key with matching sort order, collation,
and operator class. The standalone index has no owning constraint or dependent
objects and occupied 16 KiB. Its removal preserves the unique constraint and
foreign-key lookup coverage while avoiding redundant index write maintenance.

The other 22 unused-index notices have specific purposes:

| Retained indexes | Purpose |
|---|---|
| 12 full foreign-key indexes added in this release | Cover parent-row checks for all referencing rows, including revoked grants |
| `documents.subject_id`, `chunks.document_id`, `chat_sessions.user_id`, `quizzes.user_id`, `exam_papers.subject_id`, `subject_progress.subject_id` | Six existing content/student foreign-key and ownership lookups |
| Receipt and payment-audit indexes beginning with `order_id` | Order foreign-key checks and chronological evidence history |
| Confirmed-statement coverage and account/date transaction indexes | Reconciliation and the 72-hour transaction chronology checks |

Their zero recorded scan counts do not establish redundancy. Keep them and
reassess against representative traffic after payment activation; dropping these
indexes to clear an Info count would remove useful coverage. See Supabase's
[unused-index advisory](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index).

Both follow-up migrations are applied. Live catalog checks confirmed all ten
restrictive policies, zero client table grants, removal of the redundant index,
and a valid surviving unique index. Security Info findings fell from ten to zero;
performance Info findings fell from 23 to 22.

## Remaining PostgreSQL log warnings

The supplied `supabase_logs.json` contains ten warnings between 17:00:00 and
17:00:51 UTC: five each for `supautils.hint_roles` and
`supautils.restrict_extension_versions`. The same warnings were still present in
live logs at 17:31 UTC, so this is not merely an old export.

The inspected evidence points to a mismatch between managed configuration and the
installed `supautils` library: those names are absent from `pg_settings`, other
`supautils` settings originate in `/etc/postgresql-custom/supautils.conf`, and no
role or database overrides explain them. Reading `pg_file_settings` is denied.
This is an inference, not a confirmed platform diagnosis. The warning mechanism
is visible in [PostgreSQL's configuration code](https://github.com/postgres/postgres/blob/REL_17_STABLE/src/backend/utils/misc/guc.c),
and the library's settings are defined in [supautils source](https://github.com/supabase/supautils/blob/master/src/supautils.c).
An application migration or SQL extension update is not an established fix.

The current image is `17.6.1.084`; stable `17.6.1.166` is available. The dashboard
warns that an upgrade can take the database offline for up to one hour and cannot
be downgraded. It was not performed; it requires an explicitly approved downtime
window. An upgrade is not guaranteed to resolve these warnings. Recheck the logs
afterward, or ask Supabase support to inspect the managed configuration. See
[Supabase's upgrade guidance](https://supabase.com/docs/guides/platform/upgrading).

## Verification

- The disposable payment database suite passed 99 checks, with additional quota,
  concurrency and private-function authorization checks passing.
- The foreign-key regression passed with 60,000 synthetic child rows across 12
  tables. All 12 selective queries naturally selected the new indexes. Row data,
  columns, constraints, RLS, grants, existing indexes and referential actions were
  preserved; a repeated index migration failed and rolled back safely.
- The server-only policy regression passed for all ten tables, including denied
  reads and writes after deliberately adding client grants and permissive policies
  in the disposable database. Backend payment, administrator and usage workflows
  remained functional. Drifted or repeated migrations rolled back without changes.
- The redundant-index regression passed with 5,000 synthetic rows. User lookups
  naturally selected the surviving unique index; data, constraints, cascades,
  ownership filtering and other indexes were preserved. Missing, invalid, partial
  or differently ordered replacement indexes were rejected.
- Eleven live checks using the existing owner account passed again after all four
  migrations: usage reads for all
  three features, private-schema rejection (`PGRST106`), cross-user and anonymous
  execution rejection (`42501`), and denied unauthorized admin RPC execution.
  Five web endpoints returned HTTP 200.

No payment activation or subscription price change was made. Remaining work is
the managed configuration warning investigation and the optional paid
leaked-password protection feature, not another pending application migration.
