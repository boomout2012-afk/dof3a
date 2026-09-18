# Supabase advisor and database maintenance — 18 September 2026

Status: four migrations applied, maintenance completed, and the managed database
image upgraded from `17.6.1.084` to stable `17.6.1.166`. The project is healthy,
all 26 post-upgrade application checks passed, and the earlier `supautils`
warnings have not recurred in the inspected post-upgrade logs. The remaining
advisor findings and the limits of this observation are recorded below.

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

## Pre-upgrade live checks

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

The other 22 unused-index notices at the pre-upgrade snapshot have specific purposes:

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

## Managed upgrade and PostgreSQL log warnings

The supplied `supabase_logs.json` contains ten warnings between 17:00:00 and
17:00:51 UTC: five each for `supautils.hint_roles` and
`supautils.restrict_extension_versions`. The same warnings were still present in
live logs at 17:31 UTC, so this is not merely an old export.

Before the upgrade, the inspected evidence pointed to a mismatch between managed
configuration and the installed `supautils` library: those names were absent from
`pg_settings`, other `supautils` settings originated in
`/etc/postgresql-custom/supautils.conf`, and no
role or database overrides explained them. Reading `pg_file_settings` was denied.
This was an inference, not a confirmed platform diagnosis. The warning mechanism
is visible in [PostgreSQL's configuration code](https://github.com/postgres/postgres/blob/REL_17_STABLE/src/backend/utils/misc/guc.c),
and the library's settings are defined in [supautils source](https://github.com/supabase/supautils/blob/master/src/supautils.c).
An application migration or SQL extension update is not an established fix.

After explicit approval of the maintenance window, the managed upgrade started
at **18:01:09 UTC**. The dashboard reported success and the project was
`ACTIVE_HEALTHY` on image **`17.6.1.166`** by **18:07:03 UTC**, about six minutes
later. PostgreSQL remains on engine 17 and the stable release channel. No
application migration was added by this operation. See
[Supabase's upgrade guidance](https://supabase.com/docs/guides/platform/upgrading).

At **18:08:56 UTC**, both `supautils.hint_roles` and
`supautils.restrict_extension_versions` were recognized in `pg_settings` and
sourced from configuration files. PostgreSQL warning logs inspected at
**18:13 UTC**, filtered from **18:07 UTC** onward, returned no results. The observed
warning/error entries across the services were the
intentional security probes: eight API denials (`401`, `403`, `406`) and seven
PostgreSQL authorization rejections (`42501`) around **18:07:36–18:07:44 UTC**.
These match the successful negative-access checks, not failed legitimate requests.

Vercel runtime queries covering **18:07:00–18:09:19 UTC**, excluding the planned
outage, returned zero error clusters, warning/error/fatal entries, or HTTP 5xx
records. This is a bounded recovery check, not a guarantee about future traffic.

## Post-upgrade verification

The health snapshot at **18:08:12 UTC** reported **10/60 connections** and a
**98.24% cache hit ratio**. Deadlocks, blocking sessions, idle transactions older
than 60 seconds, invalid indexes, missing foreign-key index coverage, public
tables without RLS, missing statistics, and estimated dead rows were all zero.
The platform had analyzed all 27 public tables during the upgrade. Cache and
index usage statistics shortly after an upgrade are not directly comparable to
the earlier warm-instance snapshot.

The catalog check preserved all **17 migration versions**, all **ten restrictive
policies**, zero client table/column privileges on the server-only tables, and
the expected execution grants, security modes, and empty search paths of all
six usage functions.

| Advisor | Errors | Warnings | Informational findings |
|---|---:|---:|---|
| Security | 0 | 1 | 0 |
| Performance | 0 | 0 | 26 unused-index notices after the upgrade |

The security warning remains the Pro-only leaked-password protection feature.
The project remains on Free. The unused-index count increased from 22 to 26 after
the upgrade; these notices depend on recorded scans and do not establish a new
schema defect or justify removing useful indexes. The net increase comprises
nine newly reported indexes and five no longer reported; all already existed.

| Newly reported unused index | Purpose confirmed from its definition |
|---|---|
| `admin_audit_created` | Audit history ordered by creation date |
| `chunks_embedding_idx` | IVFFlat cosine vector search |
| `idx_chat_messages_session_id` | Session message lookups and foreign-key checks |
| `idx_chunks_subject_id` | Curriculum chunks filtered by subject |
| `idx_quiz_questions_quiz_id` | Quiz question lookups and foreign-key checks |
| `payment_orders_account_reconciliation` | Account, reconciliation status, and payment-date lookups |
| `payment_orders_owner_created` | Student payment history |
| `payment_receipts_owner_created` | Student receipt history |
| `subscription_grants_entitlements` | Active, unrevoked subscription entitlement lookups |

The five indexes no longer reported were `payment_matches_actor_id_idx`,
`quiz_generations_user_id_idx`, `subscription_grants_user_id_idx`,
`idx_chat_sessions_user_id`, and `idx_quizzes_user_id`. None was removed.

All **26 post-upgrade application checks passed**: 15 public-page and anonymous
API checks, plus 11 authenticated application/database checks using the existing
owner account. Login succeeded; profile, usage, administrator session, workspace
overview, and payment reads returned HTTP 200. Private-schema access, cross-user
RPC calls, anonymous RPC calls, and direct unauthorized admin RPC execution were
rejected as intended.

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

No payment activation or subscription price change was made. No application
migration remains pending. The remaining advisory work is representative-workload
review of unused indexes and the optional paid leaked-password protection feature.
