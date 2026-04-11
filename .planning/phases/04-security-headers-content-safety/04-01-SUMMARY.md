---
phase: 04-security-headers-content-safety
plan: 01
subsystem: infra
tags: [security-headers, csp, hsts, clickjacking, next-config]

# Dependency graph
requires:
  - phase: 01-cve-patch-api-auth-lockdown
    provides: "CSRF Origin checks in middleware.ts"
provides:
  - "HTTP security headers on all responses (HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy)"
  - "CSP report-only baseline covering scripts, styles, fonts, images, connections"
affects: [04-02, deployment, vercel-config]

# Tech tracking
tech-stack:
  added: []
  patterns: ["next.config.js async headers() for CDN-layer security headers", "CSP directives built as array joined with semicolons for maintainability"]

key-files:
  created: []
  modified: [next.config.js]

key-decisions:
  - "CSP in report-only mode (not enforcing) due to KaTeX unsafe-inline dependency; enforcement deferred to v2"
  - "unsafe-eval allowed in script-src for Next.js App Router hydration compatibility"
  - "Wildcard Supabase domains (*.supabase.co, *.supabase.in) in connect-src to avoid hardcoding project URL"

patterns-established:
  - "Security headers pattern: async headers() in next.config.js returning array with source '/(.*)', applied at CDN layer"
  - "CSP directive pattern: array of directive strings joined with '; ' for readability"

requirements-completed: [SEC-P02, SEC-P03]

# Metrics
duration: 2min
completed: 2026-04-11
---

# Phase 4 Plan 1: Security Headers & CSP Report-Only Summary

**HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, and CSP report-only headers on all HTTP responses via next.config.js**

## Performance

- **Duration:** 2 min
- **Started:** 2026-04-11T21:21:35Z
- **Completed:** 2026-04-11T21:23:21Z
- **Tasks:** 1
- **Files modified:** 1

## Accomplishments
- Added 5 standard security headers (HSTS, X-Frame-Options DENY, X-Content-Type-Options nosniff, Referrer-Policy, Permissions-Policy) to all HTTP responses
- Added Content-Security-Policy-Report-Only with directives covering scripts, styles, fonts, images, and Supabase API connections
- CSP allows unsafe-inline for KaTeX math rendering and Google Fonts for Cairo/Tajawal typefaces

## Task Commits

Each task was committed atomically:

1. **Task 1: Add security headers and CSP report-only to next.config.js** - `25e6773` (feat)

## Files Created/Modified
- `next.config.js` - Added async headers() function with 6 security headers covering all routes via source `/(.*)`

## Decisions Made
- CSP uses report-only mode (Content-Security-Policy-Report-Only) because KaTeX requires unsafe-inline styles; enforcement deferred to v2 when nonce-based CSP can be implemented
- unsafe-eval included in script-src for Next.js App Router hydration compatibility
- Wildcard Supabase domains (*.supabase.co, *.supabase.in) used in connect-src rather than hardcoding a specific project URL, ensuring portability across environments

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- Build static page generation fails due to missing Supabase env vars (pre-existing condition in this worktree without .env.local); compilation step succeeds confirming next.config.js is valid

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- All HTTP responses now include security hardening headers
- CSP report-only baseline is established; Plan 04-02 (AI content safety) can proceed independently
- CSP enforcement (switching from Report-Only to enforcing) requires nonce-based approach in v2

---
*Phase: 04-security-headers-content-safety*
*Completed: 2026-04-11*
