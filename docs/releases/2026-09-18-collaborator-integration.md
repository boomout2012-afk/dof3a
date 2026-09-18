# Collaborator integration release — 18 September 2026

Pulled main at `ac587e1` and integrated the remaining collaborator commit
`f9d864f` (navigation/authentication and server-rendered administration data).
Earlier redesign and quiz-review pull requests were already on main.

Review corrections cover canonical administrator authorization, untrusted display
names, authentication outage redirects, incomplete AI streams, SSE boundaries and
mobile menu keyboard access. Local credential/artifact cleanup preserves needed
local files and excludes them from Git and deployments. See the
[repository maintenance guide](../repository-maintenance.md) for the retained
documents and cleanup policy; release validation is recorded below.

## Database and deployment

Built production candidate `dpl_EqwRtPqfGJmUZyu3xY3qzqrsenfA` with production
environment variables before changing the database. Applied the following files
through Supabase MCP, verified the new schema and permissions, then promoted the
ready build to `https://dof3a.vercel.app`.

| Repository migration | Recorded hosted version |
|---|---|
| `20260918100437_usage_and_grading.sql` | `20260918100437` |
| `20260918100448_harden_admin_authority.sql` | `20260918100448` |
| `20260918100502_restrict_trigger_function_execution.sql` | `20260918100502` |

Supabase MCP assigns its own application timestamp. Receipt migration `002` was
recorded as `20260917130248`. The later
[history reconciliation](../database-migration-history.md) renames these files to
their recorded versions and restores three older migration files. At deployment,
the administration workspace existed from SQL Editor execution without its history
entry; the runbook documents its schema verification and history-only repair.
Do not rerun its CREATE TABLE SQL or apply the migrations above again.

Migration 003 preserved all data and usage counters. The 12 completed quizzes remain
readable. The 37 older unfinished quizzes require regeneration because they lack a
trusted server generation reservation. A rollback to the old quiz implementation
would require deliberately restoring its permissions and functions; prefer a
forward fix without dropping new quiz data.

## Operational state

The monthly price remains 49,999 SDG for 30 days. Checkout, receiving bank accounts
and receipt AI remain disabled. No financial record or administrator assignment
was changed during this release.

Supabase Security Advisor reports no errors. Its authenticated SECURITY DEFINER
notices concern the three intentional usage/reservation RPCs, each guarded by the
authenticated user's ID. RLS-without-policy information concerns server-only tables.
Leaked-password protection is still disabled. Previously exposed credentials still
require issuer rotation; current-tree cleanup did not revoke them or rewrite Git
history.

## Verification

455 automated tests, lint/type checking, optimized builds, disposable database
permission/concurrency tests and 32 isolated browser checks passed. The production
public-page/API-access probe passed. Live administrator login, server-rendered
settings and all administration sections/API reads passed. All 21 live browser
checks passed, including mobile focus, student preview, six student read APIs and
logout clearing access, with no browser errors or HTTP 500 responses. The full
subject/provider matrix and load testing were not repeated.
