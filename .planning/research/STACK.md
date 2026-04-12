# Technology Stack: Security Hardening & Usage Limits

**Project:** Dof3a (Launch Hardening Milestone)
**Researched:** 2026-04-11
**Scope:** Security headers, CSRF protection, rate limiting, per-user usage caps, input sanitization, CVE patching

---

## Critical Upgrade: Next.js CVE-2025-29927

| Item | Current | Required | Action |
|------|---------|----------|--------|
| Next.js | 14.2.21 | 14.2.25+ (latest: 14.2.35) | **Upgrade immediately** |

**Why this is urgent:** CVE-2025-29927 (CVSS 9.1 Critical) allows complete bypass of all middleware-based auth/security via a crafted `x-middleware-subrequest` header. This means the existing Supabase auth middleware in `src/middleware.ts` can be entirely skipped by any attacker. Every protected route (`/dashboard`, `/chat`, `/quiz`, etc.) is reachable without authentication. Fixed in 14.2.25. The upgrade is a version bump + rebuild, no code changes needed.

**Confidence:** HIGH -- CVE confirmed by Vercel postmortem, NVD, and multiple security labs.

**Source:** [Vercel Postmortem](https://vercel.com/blog/postmortem-on-next-js-middleware-bypass), [NVD CVE-2025-29927](https://nvd.nist.gov/vuln/detail/CVE-2025-29927)

---

## Recommended Stack

### 1. Security Headers (SEC-07)

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| `next.config.js` headers() | N/A (built-in) | Static security headers | Zero dependencies, Next.js native. Works for all non-dynamic headers. |

**No library needed.** Security headers are static key-value pairs. Adding a dependency for this is over-engineering. Configure directly in `next.config.js` using the built-in `headers()` async function.

**Headers to set:**

| Header | Value | Addresses |
|--------|-------|-----------|
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` | HSTS (Vercel already forces HTTPS, but HSTS adds preload) |
| `X-Frame-Options` | `DENY` | Clickjacking protection |
| `X-Content-Type-Options` | `nosniff` | MIME sniffing prevention |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Referrer leakage control |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` | Feature restriction |
| `X-DNS-Prefetch-Control` | `on` | Performance hint (safe) |

**CSP (Content Security Policy) -- separate consideration:** CSP must be added via middleware (not next.config.js) because the app uses:
- KaTeX for math rendering (needs `'unsafe-inline'` for styles or nonce-based approach)
- Google Fonts (Cairo, Almarai) -- needs `fonts.googleapis.com` and `fonts.gstatic.com`
- Supabase API calls -- needs the Supabase URL in `connect-src`

A nonce-based CSP is the correct approach for this app, implemented in middleware.

**Confidence:** HIGH -- directly from Next.js official documentation.

**Source:** [Next.js headers() docs](https://nextjs.org/docs/pages/api-reference/config/next-config-js/headers), [Next.js CSP Guide](https://nextjs.org/docs/app/guides/content-security-policy)

---

### 2. Rate Limiting -- Two Layers

This app needs two distinct rate-limiting mechanisms:

#### Layer 1: API Route Rate Limiting (SEC-03, brute-force protection)

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| `@vercel/firewall` | 1.1.2 | Per-IP rate limiting on auth and AI routes | Free on Vercel Hobby plan (1 rule, 1M requests/month). Native Vercel integration. No external service. No Redis. |

**Why `@vercel/firewall` over `@upstash/ratelimit`:**
- The project constraint is "no paid services beyond existing Gemini API + Supabase free tier."
- Upstash Redis free tier (500K commands/month) would work BUT adds another external dependency and account.
- Vercel WAF rate limiting is built into the Hobby plan since May 2025 -- 1 free rule per project, 1M allowed requests/month.
- Executes at the edge before your function even starts -- lower latency, lower compute cost.
- The `rateLimitKey` parameter supports per-user targeting (pass `userId` from Supabase auth).

**How it works:**
1. Create a WAF rule in Vercel Dashboard (Firewall > New Rule > `@vercel/firewall` condition)
2. In API routes, call `checkRateLimit(ruleId, { request, rateLimitKey: userId })`
3. If `rateLimited === true`, return 429

**Limitation:** Rate limit thresholds are configured in the Vercel Dashboard, not in code. This is acceptable for IP-level brute-force protection but not for tunable per-user daily caps (see Layer 2).

**Confidence:** HIGH -- verified via official Vercel docs and changelog.

**Source:** [Vercel Rate Limiting SDK](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting-sdk), [Hobby plan rate limiting announcement](https://vercel.com/changelog/rate-limiting-now-available-on-hobby-with-higher-included-usage-on-pro)

#### Layer 2: Per-User Daily Usage Caps (SEC-10, API cost protection)

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Supabase PostgreSQL (existing) | N/A | Daily usage counters per user per feature | Already deployed. Tunable without redeployment. No new service. Consistent via row-level locking. |

**Why Supabase tables over Redis/Upstash:**
- PROJECT.md explicitly requires: "Usage limits must be tunable without redeployment (Supabase config table)."
- The `activity_log` table already tracks per-user activity by type (`chat`, `quiz`, `guide`, `exam`).
- Daily counts can be derived with a simple `COUNT(*) WHERE created_at >= today AND user_id = X AND activity_type = Y`.
- Alternatively, create a dedicated `usage_limits` config table + `daily_usage` counter table for better performance.

**Recommended schema:**

```sql
-- Config table (tunable via Supabase dashboard, no redeployment)
CREATE TABLE public.usage_limits (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  feature text NOT NULL UNIQUE CHECK (feature IN ('chat', 'quiz', 'guide')),
  daily_limit integer NOT NULL DEFAULT 50,
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Fast daily counter (upsert pattern, one row per user per feature per day)
CREATE TABLE public.daily_usage (
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  feature text NOT NULL,
  usage_date date NOT NULL DEFAULT CURRENT_DATE,
  count integer NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, feature, usage_date)
);
-- RLS: users can read their own, server inserts via service role
```

**Check pattern in API routes:**

```typescript
// 1. Read limit from config table (cache in memory for 5 min)
// 2. Upsert daily_usage: INSERT ON CONFLICT DO UPDATE SET count = count + 1
// 3. If count > limit, return 429 with remaining time until midnight
```

**Performance note:** PostgreSQL is fine for this. Daily usage checks are single-row lookups on a primary key. At the scale of this app (free launch, student users), this will never be a bottleneck. Redis would be premature optimization.

**Confidence:** HIGH -- standard PostgreSQL pattern, project constraints explicitly require this approach.

---

### 3. Input Validation & Sanitization (SEC-08)

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| `zod` | 3.24+ (latest: 4.3.6, but use 3.x) | API route input validation and schema enforcement | TypeScript-native, zero dependencies, already the community standard for Next.js. |

**IMPORTANT: Use Zod 3.x, NOT Zod 4.x.** Zod 4 (released as `zod@4.x` on npm) is a major rewrite with breaking API changes. The stable, battle-tested version is `zod@3.24.x`. Zod 4 is too new for production use in a security-critical context.

**Why Zod and not just manual checks:**
- Every API route currently does `await req.json()` with no schema validation. This is the root cause of SEC-08.
- Zod provides runtime type checking that matches TypeScript types -- define once, validate at boundary.
- Transforms allow sanitization (trimming, length capping, regex filtering) in the same schema.
- Error messages can be localized (Arabic/English).

**What to validate on each API route:**

| Route | Schema Needed |
|-------|---------------|
| `/api/chat` | `message` max 2000 chars, `subjectId` from enum, `sessionId` optional UUID |
| `/api/quiz/generate` | `subjectId` from enum, `count` integer 1-20, `chapter` optional string max 200 |
| `/api/guide/generate` | `subjectId` from enum, `topic` max 500 chars, `chapter` optional string max 200 |
| `/api/quiz/submit` | `quizId` UUID, `answers` object with string values |
| `/api/quiz/grade` | `quizId` UUID |

**Confidence:** HIGH -- Zod is the de facto standard, version verified via npm.

**Source:** [Zod API validation in Next.js (Dub)](https://dub.co/blog/zod-api-validation), [npm zod](https://www.npmjs.com/package/zod)

---

### 4. XSS Sanitization for AI Output (SEC-08)

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| **No new library needed** | N/A | AI response rendering | The app uses `react-markdown` which already escapes HTML by default. |

**Why NOT isomorphic-dompurify:**
- The audit flagged "XSS in AI inputs" but the app renders AI responses through `react-markdown`, which does NOT use `dangerouslySetInnerHTML`. React-markdown parses markdown and renders React elements -- HTML tags in the markdown source are escaped by default.
- `isomorphic-dompurify` v3.8.0 has a known ESM/CJS compatibility issue with jsdom@28 on Vercel (`ERR_REQUIRE_ESM`), requiring pinning jsdom to 25.0.1 via overrides. This is fragile.
- If the app does NOT render raw HTML from AI responses (verified: it uses react-markdown), DOMPurify is unnecessary.

**What to do instead:**
1. Verify that no component uses `dangerouslySetInnerHTML` with AI content.
2. Ensure `react-markdown` has `allowedElements` configured to restrict what markdown features are rendered.
3. Sanitize user INPUT (via Zod) before it reaches the AI, not the AI output.

**If raw HTML rendering is found anywhere:** Use `isomorphic-dompurify@2.16.0` (v2 line, stable) instead of v3.

**Confidence:** MEDIUM -- dependent on verifying no `dangerouslySetInnerHTML` usage in the codebase.

---

### 5. CSRF Protection (SEC-01)

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Origin header validation (manual) | N/A | CSRF protection for API routes | Zero dependencies. Next.js App Router already validates Origin for Server Actions. API routes need the same check manually. |

**Why NOT `@csrf-armor/nextjs` or `next-csrf`:**
- The app uses Supabase Auth with cookie-based sessions. CSRF is a real concern for cookie-authenticated POST endpoints.
- However, all state-mutating routes are API routes (not Server Actions), so the built-in Server Action CSRF protection does not apply.
- The simplest CSRF defense: compare `Origin` header to the app's hostname in middleware. If they don't match, reject.
- SameSite=Lax on Supabase auth cookies provides additional defense-in-depth (Supabase SSR sets this by default).
- A CSRF token library adds complexity without proportional benefit when Origin validation + SameSite cookies are sufficient.

**Implementation:** Add to existing `middleware.ts`:

```typescript
// For POST/PUT/DELETE requests, verify Origin matches host
const origin = request.headers.get('origin');
const host = request.headers.get('host');
if (['POST', 'PUT', 'DELETE'].includes(request.method)) {
  if (origin && !origin.includes(host!)) {
    return new Response('Forbidden', { status: 403 });
  }
}
```

**Confidence:** HIGH -- this is the same approach Next.js uses internally for Server Actions, documented in official blog post.

**Source:** [How to Think About Security in Next.js](https://nextjs.org/blog/security-nextjs-server-components-actions)

---

### 6. Password Policy Enforcement (SEC-04)

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Zod (same as input validation) | 3.24.x | Password strength validation on signup | Already adding Zod for input validation. Reuse for password schema. |
| Supabase Auth config | N/A | Server-side password minimum length | Supabase Auth supports `min_password_length` in project settings. |

**Combined approach:** Client-side Zod validation for UX feedback + Supabase Auth server-side minimum length as backstop.

**Confidence:** HIGH.

---

### 7. Email Verification (SEC-05)

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Supabase Auth (existing) | N/A | Email confirmation on signup | Built-in feature. Just needs to be enabled in Supabase dashboard. Zero code changes for basic flow. |

**What to do:** Enable "Confirm email" in Supabase Dashboard > Auth > Settings. Supabase handles sending the confirmation email and blocking unverified logins. The free tier includes email sending for auth.

**Confidence:** HIGH -- native Supabase feature.

---

### 8. Prompt Injection Defense (SEC-09)

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| System prompt hardening (no library) | N/A | Prevent prompt leakage and jailbreaks | Defense is in the prompt engineering, not a library. |

**Approach:**
1. Strengthen system prompt with explicit refusal instructions (already partially in place in `src/lib/rag/prompts.ts`).
2. Add input filtering via Zod transforms to strip or flag suspicious patterns before they reach the AI.
3. Do NOT use a blocklist approach (too easy to bypass) -- use the system prompt to instruct the model to stay on-topic.

**Confidence:** MEDIUM -- prompt injection defense is inherently imperfect. Layered approach is best practice.

---

## Alternatives Considered and Rejected

| Category | Recommended | Alternative | Why Not |
|----------|-------------|-------------|---------|
| Rate limiting (brute-force) | `@vercel/firewall` | `@upstash/ratelimit` + `@upstash/redis` | Adds external dependency and account. Vercel WAF is free and native. |
| Rate limiting (usage caps) | Supabase PostgreSQL table | Upstash Redis | Project constraint: tunable via Supabase, no new services. Redis is premature optimization at this scale. |
| CSRF | Origin validation in middleware | `@csrf-armor/nextjs` (1.4.2) | Adds complexity. Origin + SameSite=Lax is sufficient for this app's threat model. |
| Input validation | `zod@3.24.x` | Manual `if` checks | Error-prone, no TypeScript integration, no reusable schemas. |
| XSS sanitization | Verify react-markdown is safe | `isomorphic-dompurify` (3.8.0) | ESM/CJS compatibility issues on Vercel. react-markdown already escapes HTML. |
| Security headers | `next.config.js` headers() | `next-secure-headers` npm package | Unmaintained library for something that's 10 lines of config. |
| CSP | Nonce-based via middleware | Static CSP in next.config.js | App uses inline styles (KaTeX, Tailwind) -- static CSP would break rendering or require unsafe-inline. |
| Password validation | Zod schema | `password-validator` npm | Already adding Zod. No need for single-purpose library. |
| Email verification | Supabase Auth built-in | Resend / SendGrid | Already have Supabase. Their auth email flow works on free tier. |

---

## Installation

```bash
# Upgrade Next.js to patch CVE-2025-29927
npm install next@14.2.35

# Input validation
npm install zod@3.24.4

# Rate limiting (Vercel WAF SDK)
npm install @vercel/firewall@1.1.2
```

**Dev dependencies:** None needed for security hardening.

**Total new dependencies:** 2 (`zod`, `@vercel/firewall`). Everything else is config changes, schema changes, or using existing libraries.

---

## What Does NOT Need a Library

| Need | Solution | Why No Library |
|------|----------|---------------|
| Security headers | `next.config.js` `headers()` | Static config, 15 lines |
| CSRF protection | Origin check in middleware | 5 lines of code |
| Usage caps | Supabase table + SQL query | Standard PostgreSQL pattern |
| Email verification | Supabase Auth dashboard toggle | Built-in feature |
| Password policy | Zod schema (already adding Zod) | Reuse existing dependency |
| Prompt injection defense | System prompt hardening | Engineering, not code |
| XSS prevention | Verify react-markdown safety | Already safe by default |
| robots.txt | Static file in `public/` | Just a text file |

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Next.js CVE-2025-29927 patch | HIGH | Confirmed by Vercel, NVD, version verified via npm |
| Security headers config | HIGH | Official Next.js documentation |
| `@vercel/firewall` rate limiting | HIGH | Official Vercel docs, Hobby plan availability confirmed |
| Supabase usage caps pattern | HIGH | Standard PostgreSQL, matches project constraints |
| Zod for input validation | HIGH | Community standard, version verified |
| CSRF via Origin validation | HIGH | Same approach Next.js uses for Server Actions |
| react-markdown XSS safety | MEDIUM | Needs codebase verification of no `dangerouslySetInnerHTML` |
| Prompt injection defense | MEDIUM | Inherently imperfect, best-effort layered approach |

---

## Sources

- [Vercel Postmortem on CVE-2025-29927](https://vercel.com/blog/postmortem-on-next-js-middleware-bypass)
- [NVD CVE-2025-29927](https://nvd.nist.gov/vuln/detail/CVE-2025-29927)
- [Vercel Rate Limiting SDK Docs](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting-sdk)
- [Vercel Hobby Plan Rate Limiting Changelog](https://vercel.com/changelog/rate-limiting-now-available-on-hobby-with-higher-included-usage-on-pro)
- [Next.js Security Headers Docs](https://nextjs.org/docs/pages/api-reference/config/next-config-js/headers)
- [Next.js CSP Guide](https://nextjs.org/docs/app/guides/content-security-policy)
- [Next.js Security Blog Post](https://nextjs.org/blog/security-nextjs-server-components-actions)
- [Zod API Validation (Dub)](https://dub.co/blog/zod-api-validation)
- [Upstash Redis Pricing](https://upstash.com/docs/redis/overall/pricing) -- evaluated and rejected
- [isomorphic-dompurify npm](https://www.npmjs.com/package/isomorphic-dompurify) -- evaluated and rejected
