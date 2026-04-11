---
phase: 03-usage-ux-rate-limiting
plan: 02
subsystem: security/rate-limiting, auth/signup
tags: [rate-limiting, middleware, password-validation, security]
dependency_graph:
  requires: []
  provides: [rate-limit-module, middleware-rate-limiting, password-strength-ui]
  affects: [src/middleware.ts, src/app/auth/signup/page.tsx]
tech_stack:
  added: []
  patterns: [sliding-window-rate-limit, ip-extraction-from-proxy-headers]
key_files:
  created:
    - src/lib/rate-limit.ts
  modified:
    - src/middleware.ts
    - src/app/auth/signup/page.tsx
decisions:
  - Auth rate limit set to 10 req/15min per IP (generous for failed password attempts, tight for brute-force)
  - AI rate limit set to 20 req/min per IP (headroom for rapid chat, blocks automated abuse)
  - Rate limit check placed before Supabase client creation to avoid wasting DB connections
  - Password strength uses length-only check (no complex rules per REQUIREMENTS.md out-of-scope)
  - Map.forEach used instead of for-of to satisfy TypeScript downlevelIteration constraints
metrics:
  duration: 3m
  completed: "2026-04-11T23:20:00Z"
  tasks_completed: 2
  tasks_total: 2
  files_created: 1
  files_modified: 2
requirements: [API-04, AUTH-01]
---

# Phase 03 Plan 02: Rate Limiting & Password Validation Summary

IP-based sliding window rate limiter in Next.js middleware for auth (10/15min) and AI (20/min) routes, plus client-side password strength meter with Arabic labels on signup.

## Task Results

### Task 1: In-memory rate limiter and middleware integration
**Commit:** c5c8db2
**Files:** src/lib/rate-limit.ts (created), src/middleware.ts (modified)

Created `src/lib/rate-limit.ts` with an in-memory sliding window rate limiter using a Map of IP to timestamp arrays. The `rateLimit()` function accepts an IP string and config (windowMs, maxRequests), returns `{ limited: false }` or `{ limited: true, retryAfter: N }`. Includes periodic cleanup every 60 seconds to prevent memory growth.

Integrated into `src/middleware.ts` as the first check (before Supabase client creation):
- Auth routes (`/auth/login`, `/auth/signup`, `/auth/callback`): 10 requests per 15 minutes per IP
- AI routes (`/api/chat`, `/api/quiz`, `/api/guide`, `/api/usage`): 20 requests per minute per IP
- IP extracted from `x-forwarded-for` (Vercel sets this), falling back to `x-real-ip`
- Rate-limited requests receive 429 status with `Retry-After` header and Arabic message

### Task 2: Password strength validation on signup
**Commit:** bd7f015
**Files:** src/app/auth/signup/page.tsx (modified)

Added `getPasswordStrength()` helper and `passwordError` state to the signup form:
- Visual strength meter bar (h-1.5 rounded-full) with color transitions:
  - <6 chars: red-500, 33% width, label "short" in Arabic
  - 6-7 chars: sand-400, 66% width, label "acceptable" in Arabic
  - 8+ chars: teal-500, 100% width, label "good" in Arabic
- Form submission blocked if password < 6 characters with Arabic error message
- Error clears as user types, existing `minLength={6}` HTML attribute preserved as fallback
- No complex password rules (uppercase, symbols) -- intentionally excluded per REQUIREMENTS.md

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed TypeScript Map iteration error**
- **Found during:** Task 1 verification
- **Issue:** `for (const [key, entry] of store)` caused TS2802 (Map iteration requires downlevelIteration flag)
- **Fix:** Changed to `store.forEach((entry, key) => ...)` which works without the flag
- **Files modified:** src/lib/rate-limit.ts
- **Commit:** c5c8db2

## Verification

- TypeScript compilation: PASSED (zero errors)
- ESLint: PASSED (only pre-existing warning in unrelated file)
- All acceptance criteria: PASSED (11/11 checks for Task 1, 7/7 for Task 2)

## Self-Check: PASSED

- [x] src/lib/rate-limit.ts exists
- [x] src/middleware.ts exists
- [x] src/app/auth/signup/page.tsx exists
- [x] Commit c5c8db2 exists (Task 1)
- [x] Commit bd7f015 exists (Task 2)
