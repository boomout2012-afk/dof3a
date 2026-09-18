# Supabase migration history

Project: `vofghmnqqqbxdeddzetx`. Baseline verified on 18 September 2026.

Current status: **17 local versions match the live history** after the advisor
follow-up on 18 September 2026. The final CLI dry run reports
`Remote database is up to date.` See the
[advisor and maintenance report](releases/2026-09-18-supabase-advisors.md).

The guarded repair was applied successfully on 18 September 2026. The resulting
history contained all nine canonical baseline versions. Existing history and
application schema were preserved. New additive migrations are tracked separately.

The repository now uses the versions already recorded in Supabase. Four files
had different local versions despite containing the same SQL. Three older
migrations were missing locally, and two applied schema changes had no history
entry. Reconciliation preserves existing database objects, records and history.

## Canonical baseline

| Repository file | Reconciliation |
|---|---|
| `001_multi_format_quiz.sql` | Schema already present; record missing version `001` |
| `20260331151947_remove_legacy_subjects.sql` | Recovered stored SQL byte for byte |
| `20260411210258_usage_limits_infrastructure.sql` | Recovered stored SQL byte for byte |
| `20260412001914_daily_usage_limits.sql` | Recovered stored SQL byte for byte |
| `20260917130248_receipt_payments.sql` | Renamed from `002_receipt_payments.sql` |
| `20260917150815_admin_workspace.sql` | Applied through SQL Editor; record missing history |
| `20260918100437_usage_and_grading.sql` | Renamed from `003_usage_and_grading.sql` |
| `20260918100448_harden_admin_authority.sql` | Renamed from `20260918093816_harden_admin_authority.sql` |
| `20260918100502_restrict_trigger_function_execution.sql` | Renamed from `20260918094707_restrict_trigger_function_execution.sql` |

All seven recorded migrations have one stored SQL statement and match the local
source after whitespace normalization. The four renamed files retain their
original contents. `001` is a valid numeric CLI version; its original application
time is unknown, so no timestamp was invented. New migrations use timestamp names.

The old subject-removal migration contains historical data deletion. Its recovery
is an archive of an already-applied migration, not authorization to execute it
again. These files extend the existing Dof3a schema; this history alignment does
not make a blank database reset a supported bootstrap procedure.

## Evidence for the two missing entries

The live quiz table has nullable `options`, `question_type` with the expected
default and four-value check, non-null `max_score` defaulting to 1, and nullable
`grading_feedback`.

The live admin tables match their columns, types, defaults, primary/foreign keys
and role check. Both use RLS with no client policy; service-role access is SELECT
only after the later hardening migration. The audit index and immutable trigger
are present. All three admin RPC bodies match the original migration after
whitespace normalization, including their signatures, defaults, SECURITY DEFINER
setting, empty search path and execution grants. `payment_assert_admin` matches
the applied hardening migration.

The reviewed fingerprints are stored in
[`migration-history-baseline.json`](../scripts/migration-history-baseline.json).
The schema fingerprint query is
[`migration-history-schema-fingerprint.sql`](../scripts/migration-history-schema-fingerprint.sql).
It reads database catalogs and permissions, without reading student or payment data.

## One-time metadata repair

Run this repair before any new migration. First generate the reviewed SQL locally:

```powershell
node scripts/prepare-migration-history-repair.mjs
```

The generator does not connect to Supabase. It validates the nine local baseline
files and writes ignored `.artifacts/migration-history-repair.sql`. Review that
file and target the project above through the authenticated Supabase connection.

On Windows, read and transport this file explicitly as UTF-8, for example
`Get-Content -LiteralPath '.artifacts/migration-history-repair.sql' -Raw -Encoding UTF8`.
The first live attempt used an ANSI decode, which changed non-ASCII source comments;
the source-hash guard rejected it and rolled back without changing history.
Reloading the same generated file as UTF-8 passed the guards and inserted both rows.

The transaction locks history, verifies all seven original version/name/source
fingerprints and metadata, checks the live schema fingerprint, and verifies the
two embedded source hashes. Any drift or previously repaired entry aborts the
transaction. It then inserts **only** versions `001` and `20260917150815`, with
their complete local SQL saved in `statements` and their original migration
names. That SQL is text data and is never executed. Existing migration rows are
neither updated nor deleted. The transaction returns the resulting inventory.

The preferred CLI equivalent, after the same live schema preflight, is:

```powershell
npx --no-install supabase link --project-ref vofghmnqqqbxdeddzetx
npx --no-install supabase migration repair 001 20260917150815 --status applied
```

At preparation time CLI 2.117.0 was installed in the npm cache but was not
authenticated. The guarded SQL transaction provides the same history-only repair
through the authenticated Supabase MCP connection. It does not claim the CLI's
statement splitting or `created_by` attribution; both missing entries store one
complete SQL source string, consistent with the seven existing MCP entries.

Do not run both repair paths. Never mark an unapplied migration as applied or use
`--status reverted` to remove real history merely to make a push succeed.

## Verification and future releases

After repair, compare the returned versions with the local files. Confirm the
original seven fingerprints are unchanged and both inserted entries have their
expected names, one statement and the recorded normalized hash. Run the schema
fingerprint query again to prove metadata repair did not alter the schema.

The CLI is authenticated and linked. Inspect the plan without applying SQL:

```powershell
npx --no-install supabase migration list
npx --no-install supabase db push --dry-run
```

Only new additive migrations should be pending. After those are applied and their
versions are aligned, the dry run should report no pending migrations. Do not add
`--include-all`, `--include-seed` or `--include-roles` to bypass unexpected output.
Supply credentials through normal CLI login or environment variables; keep them
out of generated SQL, command arguments, documentation and committed files.

The repair SQL passed 11 disposable PostgreSQL checks: schema/history/source
drift aborts, exactly two source-preserving inserts, unchanged existing history
and sentinel application data, and rejection of a repeated repair. Live CLI
dry-run success is separate from those local checks. The first four additive
migrations on 18 September brought the hosted history to 13 versions. Four further
migrations were then applied through `supabase db push`:

| Migration | Purpose |
|---|---|
| `20260918170931_isolate_authenticated_usage_implementations.sql` | Move three guarded usage implementations into `app_private`, retaining public invoker RPC wrappers |
| `20260918171045_index_remaining_foreign_keys.sql` | Add 12 full foreign-key indexes while preserving existing indexes and constraints |
| `20260918174116_enforce_server_only_table_policies.sql` | Explicitly deny direct client access to ten server-only tables, including alongside accidental permissive policies |
| `20260918174245_remove_redundant_progress_user_index.sql` | Remove the progress user index already covered by its unique constraint index |

The final local/live comparison matches all 17 versions. The dry run reports
`Remote database is up to date.` Storage-index repair, `ANALYZE`, and routine
`VACUUM ANALYZE` were maintenance operations and did not create migration entries.
Their results and remaining platform warnings are recorded in the
[advisor and maintenance report](releases/2026-09-18-supabase-advisors.md).

The CLI behavior and filename rules were checked against current
[repair documentation](https://github.com/supabase/cli/blob/develop/apps/cli/docs/supabase/migration/repair.md),
[repair side effects](https://github.com/supabase/cli/blob/develop/apps/cli/src/commands/migration/repair/SIDE_EFFECTS.md),
and installed command help, including `--dry-run`.
