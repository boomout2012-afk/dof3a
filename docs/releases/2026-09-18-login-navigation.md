# Login and navigation latency

## Causes and changes

- Vercel functions ran in Washington (`iad1`), while the existing Supabase
  database is in Seoul (`ap-northeast-2`). `vercel.json` now selects Seoul
  (`icn1`) for functions. This uses one region and does not move the database
  or change either service's plan.
- Password login performed a browser password exchange, an auth resolver
  redirect with another live user/membership lookup, then the destination's
  live authorization and data queries. One same-origin password endpoint now
  exchanges credentials and selects an allowed destination using the returned
  authenticated user. Destination authorization remains live.
- Login/signup middleware no longer verifies claims immediately before
  repeating live user verification. The OAuth resolver retains its own live
  authorization; middleware no longer duplicates that handler's work.
- Student pages waited for a browser `/api/profile` request before mounting
  their page content and starting page-specific requests. The server now loads
  the same projected identity and passes it to the persistent student provider.
  React's request-scoped cache is used; identities are not cached across users
  or requests. A profile request is only needed when retrying an outage.
- Login and profile retries recover from stalled requests after 20 seconds.
  Login/signup page reads no longer consume password attempts. The password
  endpoint has a separate 10-attempt/15-minute in-memory IP bucket, in addition
  to Supabase's own authentication controls.
- Login and logout use a fresh document at the authentication boundary to
  discard prior-account router/provider state. Normal sidebar links remain
  client navigation. Student loading boundaries provide immediate feedback.
- Fixed student navigation links and the administrator's student-preview link
  fully prefetch their client page interfaces. This restores the quick navigation
  previously provided by static pages after adding the server profile bootstrap.
  Payment, progress, history, and balance data still load through live APIs;
  administrator data links retain their existing freshness behavior.

## Measurement

`scripts/measure-navigation.mjs` runs a real Chrome session, measures from click
to the destination heading and mounted controls (not a guarantee that every
secondary data request is complete), and records only timings,
status codes, and URL paths. It prohibits application writes except login,
session refresh, and local logout. The same harness is used before and after the change. Browser
HTTP caching is disabled by Playwright request routing; Next.js prefetch and
client navigation remain enabled. These are individual browser samples, not
population percentiles or a guarantee for every mobile connection.

Required environment variables: `NAVIGATION_URL`, `NAVIGATION_EMAIL`, and
`NAVIGATION_PASSWORD`. Optional variables:

- `NAVIGATION_REPORT`: report location; defaults to `.artifacts/navigation.json`.
- `NAVIGATION_COOKIE_JAR`: Vercel preview bypass cookies, never app sessions.
- `NAVIGATION_STUDENT_TABS=1`: include student preview sidebar navigation.
- `NAVIGATION_CHECK_LOGOUT_BACK=1`: check Back after logout does not restore the
  administrator screen.
- `NAVIGATION_CHECK_REFRESH=1`: mark only the local session's cached expiry stale,
  retaining the original signed tokens, and verify the server refreshes and
  persists replacement session cookies. The check requires server `Set-Cookie`
  headers, a rotated refresh token, and a future cached expiry; token values
  never enter the report. This exercises real refresh without
  waiting for the access token's actual cryptographic expiration.

Reports and cookies stay in ignored `.artifacts/`; passwords are never stored
in the report. Run `node scripts/measure-navigation.mjs` with the above values
provided through your local environment.

## Documentation

The region choice follows [Vercel's function region guidance](https://vercel.com/docs/functions/configuring-functions/region)
and [region mapping](https://vercel.com/docs/regions). Current Next.js and
Supabase documentation was consulted through Context7 for dynamic prefetch,
request-scoped caching, and the distinction between verified claims and live
user verification.

## Verification

Source: `3ad1c8e` (login, bootstrap, region, and student prefetch changes).
Verified and promoted deployment: `dpl_2GeUAfogZ4MmoxgT8X239WtFisfr`, runtime
region `icn1`. Live URL: <https://dof3a.vercel.app>.

- 562 unit tests passed; lint, TypeScript, and production build passed.
- 49 local browser checks passed, including bootstrap without a browser profile
  request, profile outage/retry, onboarding, administrator preview, role guards,
  mobile navigation, login transport failure/retry, and switching to a student
  after administrator logout. Fixtures use `localhost` consistently with Next's
  local URL normalization; the real same-origin guard is unchanged.
- Candidate and live browser checks passed login, sidebar links, Back after
  logout, a second login, server-side session refresh/cookie persistence, and
  anonymous denial after logout. Every sidebar transition stayed client-side.
  Final runs had no browser errors, failed requests, or unexpected writes.
- All 15 public/anonymous endpoint checks passed. The verified deployment's
  runtime error/fatal log scan returned no entries.
- No database schema, account/password, payment price, or payment activation
  changes were needed for this release.

Matched cache-disabled browser samples, in seconds (single sessions):

| Flow | Before | Live after |
| --- | ---: | ---: |
| First login in a new browser session | 6.950 | 7.855 |
| Login again after logout | 4.087 | 2.197 |
| Admin tabs, first-round median | 1.996 | 0.843 |
| Admin tabs, second-round median | 1.997 | 0.850 |
| Enter student preview | 2.545 | 0.054 |
| First chat tab | 0.103 | 1.656 |
| Quiz | 0.212 | 0.089 |
| Guides | 0.081 | 0.031 |
| Exams | 0.089 | 0.026 |
| Billing | 2.043 | 1.352 |
| Progress | 2.031 | 0.846 |
| Settings | 0.145 | 0.073 |
| Return to dashboard | 0.339 | 0.045 |

First login and first chat are still affected by resource loading and network
conditions; the changes do not make every first visit instantaneous. A separate
live login/logout check with normal HTTP caching measured **3.976 seconds** on
the first login and **2.557 seconds** on repeat, with 19 and 24 cached static
resources respectively. It had no browser errors or unexpected writes. These
normal-cache values are not used as an apples-to-apples before/after comparison.

An earlier intermediate deployment made student tabs slower until full student
prefetch was restored. An isolated hydration error on that intermediate run did
not reproduce in the final candidate or live checks; no errors were suppressed.
Raw local timing reports remain ignored under `.artifacts/`.

## Repository cleanup

- Removed Claude/GSD instructions, planning output, and the dangling local GSD
  junction. The junction was unlinked without traversing its external target.
- Moved useful payment contracts to `docs/payments/database.md`, design guidance
  to `docs/design.md`, and the historical HTML audit to `docs/audits/`.
- Updated documentation links and consolidated ignore rules so agent metadata,
  secrets, and generated output stay out of Git and deployments. Fourteen local
  documentation links and 27 ignore cases were checked.
- Removed 829,095,287 bytes (about 791 MiB) of generated Next build output and
  obsolete local test build/database directories. Source, migrations, test
  commands, active evidence, credentials, and personal documents were preserved.
- Both personal memo hashes were unchanged; the user's existing DOCX edit stays
  outside these commits.
