# Verification — 2026-09-17

| Check | Result |
| --- | --- |
| Full Vitest suite | 292 tests passed across 16 files |
| Payment PostgreSQL tests | 99 assertions passed on disposable local PostgreSQL 15 |
| Usage/grading SQL + concurrent connections | Passed; authenticated caller checks, quota boundaries, reservations, grading leases, idempotent completion and entitlement expiry |
| TypeScript | `npx tsc --noEmit` passed; production build typecheck passed |
| Lint | Passed with one preexisting chat-page `subjects` hook dependency warning |
| Production build | `npm run build` passed; 30 static pages generated and API routes compiled |
| Browser smoke | 16 checks passed in real headless Chrome at 320px and 1280px; no browser errors, CSP reports or horizontal page overflow |
| Patch whitespace | `git diff --check` passed |

Browser smoke includes enabled/disabled billing, consent gating, private upload
flow, receipt activation, admin reason/field validation, unknown-statement blocking,
confirmation reset after edits, confirmed statements, order/statement/transaction/
audit pagination, search/filter page reset, fresh-administrator access before
student onboarding, preserved onboarding on student routes, and responsive layouts. Screenshots
were visually inspected. Browser fixtures are synthetic and payment/auth APIs are
mocked; this is not a claim of live Supabase or bank-provider verification.

Database tests exercise real transactions, unique constraints and concurrent
connections, with Supabase auth/storage role stubs. Cases include duplicate image
hashes and references, parallel acceptance, owner/admin boundaries, immutable
evidence, provider-outage manual approval, replacement upload deadlines retaining
original transfer dates, exact settlement, wrong amounts/accounts/dates, reversed
credits, repeated imports, complete/partial/gapped daily coverage, outgoing debits,
manual matches, revocation/restoration and no automatic revocation on flags.

API tests run the real handlers and validation with mocked DB/provider boundaries.
They cover unauthorized/admin/origin failures, strict request shapes, owner-derived
IDs, cross-user evidence access, claims/retries, untrusted extraction and provider
failure without granting access. Parser tests use actual XLSX bytes and exercise
identifier precision, leading zeros, invalid CSV, resumable imports and actual
decompression limits.

Artifacts are ignored under `.artifacts/payments-ui/`. Reproduce checks with the
documented npm commands. Existing Browserslist data is outdated. Dependency audit
has 21 preexisting entries (2 critical/13 high/4 moderate/2 low); no newly introduced
dependency advisory remains after the scoped UUID override.

Additive migration 002 was applied to Supabase as `20260917130248`, then the
owner-requested 49,999 SDG price and payment administrator were provisioned and
read back. Actual Supabase password sign-in succeeded. A synthetic PNG was uploaded
using a real signed upload token; signed retrieval returned 200 with identical
bytes, public retrieval was denied (400), and the test object was removed. Checkout
and all banks remain disabled. Migration 003, live paid Gemini extraction and
paired bank statement validation remain release gates.
The initial Git-triggered preview failed at prerender because Vercel Preview
lacked the public Supabase URL/key. After the owner completed Vercel CLI login,
the branch-scoped Preview variables were configured, including a sensitive
server-only service-role key; receipt extraction remains disabled.

Deployment `dpl_HTTdVmJGKH9DgTakirRYRykni2Ua` at application commit `a22538d`
built successfully. Real Chrome against the hosted deployment and real Supabase
verified the exact admin return destination after login, administration GET 200,
configured price 4,999,900 minor units, disabled checkout/three disabled banks,
same-origin invalid POST 400, and signed-out administration GET 401. No browser
errors occurred. Screenshots/report are in ignored `.artifacts/payments-live/`.
Vercel preview protection stayed enabled; the authenticated CLI's automation
cookie was used for testing. No production application promotion was performed.
