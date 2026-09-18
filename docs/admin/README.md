# Administration workspace

Current release status: [18 September integration and deployment](../releases/2026-09-18-collaborator-integration.md).
Canonical migration filenames and the verified history repair are documented in
[Supabase migration history](../database-migration-history.md).
The activation notes below retain their original date; migration 003 and the two
authority/trigger corrections are now applied in the connected database.

Administrators sign in through the normal login page and are resolved to `/admin`.
The admin layout checks membership on the server. Student pages redirect staff
to administration; `/dashboard?preview=student` explicitly enables a student preview.
Preview uses the staff account and does not impersonate a student. Study actions
in preview still use that account's normal backend allowances.

## Pages and permissions

There are only two administrator roles:

| Area | Site admin (`owner`) | Payments, students and subscriptions (`payments`) |
|---|---|---|
| Overview and own account | Yes | Yes |
| Students, subscriptions, receipts, statements, plans, banks, payment audit | Yes | Yes |
| Site audit | Yes | No |

The team/permissions page and its API have been removed. There is no content-only
role or in-app role editor. `admin_memberships` is the server-side authority;
existing payment administrators retain payment/student access. Role assignments
are maintained directly in Supabase by the project administrator. With the
authority hardening migration below, payment actions also use membership: a stale
`payment_admins` row cannot preserve revoked access, and a current member does not
need a duplicate legacy row. Signup metadata cannot assign roles. The designated
main administrator is zoomout2016@gmail.com.

## Activate against the connected Supabase project

The additive migration requires existing migration 002 and the profiles table. It does not require or apply quiz migration 003.

1. Run `npx supabase login` locally. Do not paste the token into chat or commit it.
2. Run `node scripts/setup-admin-workspace.mjs CONFIRMED_OWNER_EMAIL` with the
   existing account designated as owner. The helper checks whether the schema
   exists, applies `20260917150815_admin_workspace.sql` when needed, reapplies the
   idempotent authority hardening migration, assigns that owner, keeps legacy
   payment access compatible, and reads back the result.
3. Sign in again and open `/admin`. No deployment or Git push is performed.

If CLI access is unavailable, the helper prepares `.bg-shell/admin-activation.sql`
before invoking the CLI. A project owner can run that file in Supabase SQL Editor.
Do not rerun an old generated file after its migration has already been applied;
rerun the helper to regenerate only the still-needed steps.

## Database hardening and release order

Apply `20260918100448_harden_admin_authority.sql` after the administration workspace
migration. It does not assign, delete or change any administrator role, plan, bank
account or financial record. It removes inherited write/truncate privileges from
the two admin tables and makes payment SQL authorization read `admin_memberships`.
The server role retains SELECT and its explicitly permitted RPCs. Anonymous and
authenticated clients have no direct access to admin tables or admin RPCs.

The original migration is preserved because it has already been applied. Hosted
Supabase can give newly created tables broad service-role permissions through
default privileges; granting SELECT alone does not remove those permissions.
The additive correction explicitly revokes them before granting SELECT.

SQL Editor and `supabase db query` execution do not register migration history.
For an installation activated that way, verify the actual schema and reconcile
the corresponding migration history before using `supabase db push`; otherwise
the CLI may try to create tables that already exist. Do not mark an unapplied
migration as applied. Release the separate quiz/usage migration 003 with the
compatible application using the [payment release procedure](../payments/README.md).

The earlier preflight found the administration schema without its history entry.
The later baseline review verified the complete live schema and all three admin
RPC bodies before preparing the history-only repair. Follow the linked runbook;
do not rerun the original `CREATE TABLE` migration. The usage/grading migration is
already recorded under canonical version `20260918100437`.

Local regression verification includes Supabase-style default table grants,
denied service-role INSERT/UPDATE/DELETE/TRUNCATE, immutable populated audit rows,
an active owner with no legacy row, a revoked member with a stale legacy row, and
anonymous/authenticated table and RPC denial. The full disposable database suite
also runs the 99 payment assertions and migration 003 usage/grading concurrency
checks. These local checks do not apply any live database changes.

## Trigger function execution

`20260918100502_restrict_trigger_function_execution.sql` conditionally removes
PUBLIC, `anon` and `authenticated` EXECUTE from the existing zero-argument
`handle_new_user()` and `rls_auto_enable()` trigger functions. It preserves their
definitions, trigger attachments, owners and existing service-role grants. It
does not change other function permissions or password-protection settings.

The disposable database suite proves direct calls are denied while an existing
signup trigger still creates its profile and the existing DDL event trigger still
enables RLS on a new table. Both operations run as a role without function EXECUTE.
The migration also succeeds when the functions are absent and when applied again.

## Study content

There is no manual curriculum-management page or PDF-upload feature in the admin
workspace. Existing chatbot sources, retrieval, ingestion scripts and student exam
papers remain unchanged. Student chat bodies and generated answers are not exposed
in the students page. Financial decisions use the existing audited payment workflow.

## Verification

- `npm test -- --maxWorkers=2`: permission matrix, route authorization, input
  validation, subscription and existing module tests.
- `npm run test:payments:db`: disposable local PostgreSQL only, includes admin
  membership, permission separation, audit integrity and revocation.
- `npm run build`: production build and type checks.

Visual checks use an isolated local fixture with synthetic data, not live financial
records. Password changes are performed by the signed-in administrator using the
current password and the Supabase user API, never the service-role password setter.

## Activation status

Applied the additive administration schema to project `vofghmnqqqbxdeddzetx` on
2026-09-17 through the signed-in Supabase SQL Editor, together with the explicitly
approved owner assignment for zoomout2016@gmail.com. Verified the owner by reading
back the membership and matching the account email. Overview and student lookup
RPCs work; anonymous table/function access and unknown actors are denied. No
additional staff account was assigned. The separate quiz migration 003 remains
unapplied remotely. The application changes are local and have not been deployed.

Theme verification: shared Dof3a headers, Cairo/Almarai fonts, and mint/peach/blue/yellow
palette checked in light and dark modes. The 390px student-management preview had
no page overflow. Visual checks used synthetic records; real database authorization
was verified separately. Production build and 360 unit tests passed. The refreshed
Supabase Security Advisor reports no errors; its seven warnings concern existing
usage/trigger functions and password protection, not the new admin functions.

## Admin navigation performance

Payment reads accept a validated `view` and load only tables needed by that tab.
Plans, banks and payment audit each make one database request instead of ten.
Orders still load the evidence and transaction candidates needed for review;
statements retain reconciliation data and independent pagination. Legacy callers
without a view retain the complete response. Switching tabs remounts the scoped
workspace so records from the previous section cannot appear as current data.

Layout/page authorization is shared only within a React server render. API handlers
still authenticate and check permissions on each request; middleware avoids a
redundant auth lookup for these protected admin API handlers. No cross-user or
persistent authorization cache is introduced. Loading UI keeps navigation responsive.

Read-only measurements against the connected database on 2026-09-17: warm full
summary 737–882 ms, plans 375–467 ms, banks 368–379 ms, audit 348–363 ms. These measure
data retrieval, not complete browser navigation; cold connections and network
conditions vary. Production build and 368 unit tests passed after this change.
