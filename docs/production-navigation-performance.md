# Production navigation performance — 17 September 2026

## Finding and fix

The delay was not limited to development compilation. Admin navigation waited for
server authentication and membership checks, then mounted a client component
which repeated authentication and permission checks before fetching its data.

Admin pages now fetch their initial, section-specific data during the existing
authenticated server render. The browser uses that response without immediately
requesting the same data again. Search, pagination, explicit refresh and mutation
refresh still use the authenticated APIs. Initial data lives in the current page's
React context; it is not a persistent cache shared between users.

Middleware now verifies claims using Supabase's signature-verifying `getClaims`
method. Asymmetric tokens can use cached public signing keys; symmetric tokens
fall back to remote verification. API handlers retain their independent `getUser`
and permission checks. Redirects retain refreshed cookies and use private,
non-cacheable responses. Settings and onboarding are included in the protected
routes. Modern admin membership is authoritative once its table exists, avoiding
the unnecessary legacy-role query for ordinary students.

## Controlled production measurements

An actual `next build` / `next start` instance was tested against an isolated,
in-memory Supabase fixture with **300 ms added per backend request**. Measurements
include the page response and initial data requests. They are one sample per
route, not a statistical load test or measurements from Vercel. The fixture uses
symmetric tokens, so these results do not include the extra saving available from
local asymmetric signature verification. Before version: `806e23e`.

| Page | Before | After |
| --- | ---: | ---: |
| Admin overview | 1,914 ms | 1,267 ms |
| Students | 1,871 ms | 1,252 ms |
| Plans | 1,881 ms | 1,250 ms |
| Bank accounts | 1,875 ms | 1,259 ms |
| Payment orders | 1,874 ms | 1,257 ms |
| Statements | 1,881 ms | 1,261 ms |
| Payment audit | 1,871 ms | 1,242 ms |
| Admin audit | 1,873 ms | 1,255 ms |
| Admin account | 935 ms | 935 ms |
| Student dashboard | 1,379 ms | 1,070 ms |
| Chat history | 949 ms | 951 ms |
| Quiz history | 952 ms | 954 ms |
| Summary list | 951 ms | 941 ms |
| Exams | 945 ms | 936 ms |
| Progress | 952 ms | 953 ms |
| Billing | 1,264 ms | 1,251 ms |
| Settings | 315 ms | 323 ms |

The eight admin data pages improved by approximately one third. Each removes one
authentication and one role lookup from initial loading. The account page has no
data waterfall to remove. Small differences on unchanged student pages are noise.

A read-only live query check found the plan query executed in 0.659 ms, compared
with observed end-to-end Supabase request times of roughly 587–1,675 ms. This
supports reducing network round trips; it does not establish the performance of
every query or of a larger production dataset. The database is in Seoul, so
deployment region and the user's network still affect response time.

## Verification and limits

- 412 automated tests passed across 26 files, including initial-data authorization,
  query selection, invalid sessions, rate limiting and refreshed-cookie redirects.
- Lint, type checking and the production build passed.
- The real local production build passed 23 unauthenticated API checks and four
  public-page checks.
- Browser checks against the isolated production fixture verified admin sign-in,
  navigation, student search, plans refresh, payment tab changes, statement filters
  and sign-out. Payments staff were denied the owner-only admin audit page.
  Backend request counts confirmed no duplicate initial data fetch.
  No browser warnings or errors were recorded during those checks.

The running local server uses the production build on port 3107. No live financial
records or database schema were changed for this investigation. AI generation
latency and concurrent production traffic were not benchmarked here. The existing
database migration, provider quota and key-rotation release requirements remain
documented in [the system audit](system-audit-2026-09-17.md). A hosted deployment
and authenticated Vercel smoke test are still required before asserting that the
deployed site contains these improvements.
