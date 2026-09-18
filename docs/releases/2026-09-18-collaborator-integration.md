# Collaborator integration release — 18 September 2026

Pulled main at `ac587e1` and integrated the remaining collaborator commit
`f9d864f` (navigation/authentication and server-rendered administration data).
Earlier redesign and quiz-review pull requests were already on main.

Review corrections cover canonical administrator authorization, untrusted display
names, authentication outage redirects, incomplete AI streams, SSE boundaries and
mobile menu keyboard access. Local credential/artifact cleanup preserves needed
local files and excludes them from Git and deployments. See the
[review record](../../.planning/quick/260918-fyq-review-and-integrate-collaborator-improv/REVIEW.md)
for detailed scope and validation.

## Database and deployment

Built production candidate `dpl_EqwRtPqfGJmUZyu3xY3qzqrsenfA` with production
environment variables before changing the database. Applied the following files
through Supabase MCP, verified the new schema and permissions, then promoted the
ready build to `https://dof3a.vercel.app`.

| Repository migration | Recorded hosted version |
|---|---|
| `003_usage_and_grading.sql` | `20260918100437` |
| `20260918093816_harden_admin_authority.sql` | `20260918100448` |
| `20260918094707_restrict_trigger_function_execution.sql` | `20260918100502` |

Supabase MCP assigns its own application timestamp. Receipt migration `002` was
previously recorded as `20260917130248`. The administration workspace migration
`20260917150815_admin_workspace.sql` already exists in the database from SQL Editor
execution but is not recorded in migration history. Before future blanket
`supabase db push`, reconcile this baseline using the documented migration repair
workflow after verifying the existing schema. Do not rerun its CREATE TABLE SQL or
apply the table above again merely because local and hosted versions differ.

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
