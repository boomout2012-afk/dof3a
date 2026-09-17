# Administration workspace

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
are maintained directly in Supabase by the project administrator, keeping
`payment_admins` synchronized for the existing payments module. Signup metadata
cannot assign roles. The designated main administrator is zoomout2016@gmail.com.

## Activate against the connected Supabase project

The additive migration requires existing migration 002 and the profiles table. It does not require or apply quiz migration 003.

1. Run `npx supabase login` locally. Do not paste the token into chat or commit it.
2. Run `node scripts/setup-admin-workspace.mjs CONFIRMED_OWNER_EMAIL` with the
   existing account designated as owner. The helper checks whether the schema
   exists, applies `20260917150815_admin_workspace.sql` when needed, assigns that
   owner, synchronizes payment access, and reads back the result.
3. Sign in again and open `/admin`. No deployment or Git push is performed.

If CLI access is unavailable, the helper prepares `.bg-shell/admin-activation.sql`
before invoking the CLI. A project owner can run that file in Supabase SQL Editor.
Do not rerun an old generated file after its migration has already been applied;
rerun the helper to regenerate only the still-needed steps.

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
