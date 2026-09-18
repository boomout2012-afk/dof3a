# System audit — 17 September 2026

This audit covers the student and two-role admin application. It is a regression
and performance review, not a guarantee that every possible input or production
load has been tested.

## Changes

- Admin sections fetch only the data their tab needs. Plans, banks and payment
  audit each use one data query instead of ten. Server-page permission lookups
  are deduplicated within a request.
- All API handlers enforce their own authentication; middleware no longer makes
  a duplicate authentication request. The exams endpoint now checks identity
  explicitly too. Rate limiting and database permissions remain enforced.
- Student account startup uses one browser request with concurrent profile and
  role reads. Failure offers a retry instead of leaving an empty dashboard.
- Progress reads run concurrently. Saved-summary lists omit document bodies.
  Generating a summary no longer records progress twice.
- Chat handles split JSON and Arabic UTF-8 packets, final events without newlines,
  interrupted streams and persistence errors. Message pairs save atomically in
  one insert. Existing sessions are checked for ownership before quota or AI work.
- Restored chats resolve their subject correctly and cancel stale history loads.
  Student tools consistently use the student's selected subjects.
- AI requests have deadlines (10 seconds for embeddings, 45 for generation).
  Retrieval embeds the question and resolves its subject concurrently. Both
  Gemini and Ollama stream decoders preserve split packets; empty Gemini answers
  fail explicitly. Gemini credentials are sent in a header, not the URL.
- Usage indicators refresh after generation. History/progress outages are shown
  as errors rather than empty results. Invalid quiz HTML nesting was corrected.
- Removed a hard-coded Supabase service-role key from three legacy import
  scripts. They now load credentials from ignored environment files. The exposed
  key must be rotated; removal from current source does not remove Git history.
- Next.js was upgraded from 14.2.35 to 15.5.25 with React 19, asynchronous request
  APIs and matching lint/types. Dependency updates and scoped overrides remove
  the advisories reported by npm audit. Tailwind's plugin uses an ESM import so
  development startup also works with the installed Node runtime.

## Verification

| Check | Result |
| --- | --- |
| Unit/route regressions | 387 passing tests, including stream boundaries, ownership, account reads, quota enforcement and payments |
| Disposable local PostgreSQL | 99 payment assertions plus usage/grading concurrency, expired leases, role privacy/revocation and audit checks passed |
| Actual HTTP endpoints | 23 anonymous API requests rejected with 401; four public pages returned 200 |
| Browser, isolated synthetic backend | Student sign-in/out, dashboard, streamed chat and saved history, summary generation/list/detail, quiz generation/submission/results, exam empty state, progress, billing availability, settings and theme checked |
| Admin browser checks | Overview, students, orders, statements, plans, banks, payment audit, admin audit and account loaded; payments staff could not open the owner-only audit page |
| Responsive check | Student settings switched to mobile navigation, with no measured horizontal document overflow; desktop and dark theme inspected |
| Lint, type checking and production build | Passed |
| npm audit | Zero reported vulnerabilities after updates |

Browser checks used an in-memory backend, not real payments. Payment transitions,
authorization and concurrency were independently tested in disposable PostgreSQL.
Password changes, real receipt uploads, financial approval and production load
testing were not performed. The older `test:payments:ui` script predates the new
admin navigation and is not counted as passing evidence for this audit.

## Live AI results and release requirements

The focused live physics run passed chat, quiz and guide checks (3/3). The full
17-subject matrix then finished with **8 passed and 43 failed**: 42 requests hit
Gemini's reported free-tier quota (limit 20), and one English guide failed an
outdated test that demanded Arabic text. The language assertion now follows the
subject's configured prompt language. It has not been re-run against the provider
because the quota was exhausted. Integration tests now stop early on failure and
do not repeatedly retry a 429 quota response.

The connected database is still missing
`supabase/migrations/20260918100437_usage_and_grading.sql`. Its quiz-generation and grading
tables/functions and subscription-usage RPCs must be released with this app using
the coordinated process in [payments/README.md](payments/README.md). Do not apply
its restrictive quiz-write policies while an incompatible older app is serving
students. The admin-workspace migration was applied in the earlier setup.

Before production release, complete that coordinated database/app update, provide
sufficient Gemini quota, re-run the live subject matrix, and smoke-test an actual
student account. Rotate the exposed Supabase service-role key and update the
local and hosted server environments together. Paid checkout and automatic receipt extraction remain governed
by the owner's existing configuration; this audit did not enable them or modify
live financial records.

## Reproduction

- `npm ci`
- `npm test`
- `npm run lint`
- `npm run build`
- `npm run test:payments:db` with disposable PostgreSQL on port 55439
- `npm run start -- --port 3107`, then `npm run test:http`
- `npm run test:integration` with working Supabase/provider environment and quota

Private account data is not persistently cached. Network latency to Supabase and
AI generation time remain part of real response time. History pagination at large
scale and concurrent chat/guide progress-counter updates remain areas for further
load testing; this audit does not certify them under production-scale traffic.
