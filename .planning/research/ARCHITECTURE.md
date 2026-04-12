# Architecture Patterns

**Domain:** Launch hardening for Next.js 14 + Supabase AI study app
**Researched:** 2026-04-11

## Recommended Architecture

Three concerns integrate into the existing layered architecture (Presentation / API / RAG / Data) without restructuring it. Each hooks into a specific seam that already exists.

```
Browser Request
      |
      v
+---------------------+
|  Next.js Middleware  |  <-- Security headers, auth redirect (EXISTS)
|  (src/middleware.ts) |  <-- ADD: rate limiting (in-memory Map)
+---------------------+
      |
      v
+---------------------+
|  API Route Handler   |  <-- Auth check via supabase.auth.getUser() (EXISTS)
|  (src/app/api/...)   |  <-- ADD: usage limit check (Supabase query)
|                      |  <-- ADD: usage increment (Supabase upsert)
+---------------------+
      |
      v
+---------------------+
|  RAG / AI Provider   |  (no changes)
+---------------------+
      |
      v
+---------------------+
|  Supabase Database   |  <-- ADD: usage_limits table (config)
|                      |  <-- ADD: daily_usage table (per-user counters)
+---------------------+
```

```
Mobile Layout
+---------------------------+
|  Header (fixed top)       |  <-- EXISTS, shrink-0 glass, z-50
+---------------------------+
|                           |
|  Main content (scroll)    |  <-- EXISTS, flex-1 overflow-y-auto
|                           |
+---------------------------+
|  Bottom Nav (fixed bottom)|  <-- EXISTS, but disappears on scroll
+---------------------------+      FIX: change from shrink-0 to fixed/sticky
```

### Component Boundaries

| Component | Responsibility | Communicates With |
|-----------|---------------|-------------------|
| `src/middleware.ts` | Auth redirect, security headers, IP-based rate limiting | Next.js runtime, Supabase auth |
| `src/lib/usage.ts` (NEW) | Check + increment daily usage counters | Supabase `daily_usage` + `usage_limits` tables |
| `src/app/api/*/route.ts` | Feature handlers (chat, quiz, guide) -- call usage check after auth | `usage.ts`, RAG chain, Supabase |
| `usage_limits` table (NEW) | Admin-tunable per-feature daily limits | Read by `usage.ts`, edited via Supabase dashboard |
| `daily_usage` table (NEW) | Per-user per-feature daily counter | Written by `usage.ts` |
| `next.config.js` | Security headers configuration | Vercel deployment |
| Authenticated layout | Desktop sidebar + mobile bottom nav | UserProfileContext, client-side navigation |

### Data Flow

**Usage Limit Check (on every AI-consuming request):**

```
1. API route handler receives request
2. Auth check: supabase.auth.getUser() -> userId
3. Call checkAndIncrementUsage(userId, "chat") from src/lib/usage.ts
4. usage.ts queries daily_usage WHERE user_id = X AND feature = "chat" AND date = today
5. usage.ts queries usage_limits WHERE feature = "chat" to get max_daily
6. If count >= max_daily -> return { allowed: false, remaining: 0 }
7. If allowed -> upsert daily_usage (increment count)
8. Return { allowed: true, remaining: max_daily - count - 1 }
9. API route either proceeds to RAG or returns 429 with remaining info
```

**Security Middleware Chain Order:**

```
1. Security headers (set on every response via next.config.js headers())
2. Middleware fires (src/middleware.ts):
   a. Rate limit check (IP-based, in-memory Map) -- reject 429 if exceeded
   b. Supabase auth session refresh (existing cookie management)
   c. Auth redirect logic (existing protected/auth path checks)
3. API route fires:
   a. supabase.auth.getUser() (existing)
   b. Usage limit check via usage.ts (NEW)
   c. Business logic (existing)
```

## Patterns to Follow

### Pattern 1: Usage Tracking via Supabase (No Redis)

**What:** Store daily counters in a Supabase table, check and increment atomically using an RPC function. Limits are stored in a separate config table editable via Supabase dashboard.

**When:** Every API route that calls the AI provider (chat, quiz/generate, guide/generate).

**Why not Redis/Upstash:** Project constraint says free launch, no paid services. Supabase free tier includes PostgreSQL -- use it. The user volume is small (Sudanese Year 12 students, not global SaaS). A database round-trip per request is fine at this scale.

**Table design:**

```sql
-- Admin-tunable limits (edit via Supabase dashboard, no redeployment)
CREATE TABLE public.usage_limits (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  feature text NOT NULL UNIQUE CHECK (feature IN ('chat', 'quiz', 'guide')),
  max_daily integer NOT NULL DEFAULT 20,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Per-user daily counters
CREATE TABLE public.daily_usage (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  feature text NOT NULL CHECK (feature IN ('chat', 'quiz', 'guide')),
  usage_date date NOT NULL DEFAULT CURRENT_DATE,
  count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, feature, usage_date)
);

-- Index for fast lookups
CREATE INDEX daily_usage_lookup_idx ON public.daily_usage (user_id, feature, usage_date);

-- RLS: users can only see/modify their own usage
ALTER TABLE public.daily_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_limits ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own usage"
  ON public.daily_usage FOR SELECT
  USING (auth.uid() = user_id);

-- usage_limits readable by all authenticated users (it's config, not sensitive)
CREATE POLICY "Authenticated users can read limits"
  ON public.usage_limits FOR SELECT
  TO authenticated
  USING (true);

-- Seed default limits
INSERT INTO public.usage_limits (feature, max_daily) VALUES
  ('chat', 30),
  ('quiz', 10),
  ('guide', 10);
```

**Atomic check-and-increment RPC:**

```sql
-- Atomically check limit and increment counter; returns allowed + remaining
CREATE OR REPLACE FUNCTION check_and_increment_usage(
  p_user_id uuid,
  p_feature text
)
RETURNS TABLE (allowed boolean, remaining integer, max_daily integer)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_max integer;
  v_current integer;
BEGIN
  -- Get the limit for this feature
  SELECT ul.max_daily INTO v_max
  FROM public.usage_limits ul
  WHERE ul.feature = p_feature;

  -- Default to 20 if no config row
  IF v_max IS NULL THEN
    v_max := 20;
  END IF;

  -- Upsert the daily counter, returning the NEW count
  INSERT INTO public.daily_usage (user_id, feature, usage_date, count)
  VALUES (p_user_id, p_feature, CURRENT_DATE, 1)
  ON CONFLICT (user_id, feature, usage_date)
  DO UPDATE SET count = public.daily_usage.count + 1
  RETURNING public.daily_usage.count INTO v_current;

  -- If over limit, roll back the increment
  IF v_current > v_max THEN
    UPDATE public.daily_usage
    SET count = count - 1
    WHERE user_id = p_user_id AND feature = p_feature AND usage_date = CURRENT_DATE;

    RETURN QUERY SELECT false, 0, v_max;
  ELSE
    RETURN QUERY SELECT true, (v_max - v_current)::integer, v_max;
  END IF;
END;
$$;
```

**TypeScript usage helper (`src/lib/usage.ts`):**

```typescript
import { SupabaseClient } from "@supabase/supabase-js";

type Feature = "chat" | "quiz" | "guide";

interface UsageResult {
  allowed: boolean;
  remaining: number;
  maxDaily: number;
}

export async function checkUsage(
  supabase: SupabaseClient,
  userId: string,
  feature: Feature
): Promise<UsageResult> {
  const { data, error } = await supabase.rpc("check_and_increment_usage", {
    p_user_id: userId,
    p_feature: feature,
  });

  if (error) {
    // Fail open: if usage check fails, allow the request
    // but log for monitoring
    console.error(`[usage] check failed for ${userId}/${feature}:`, error.message);
    return { allowed: true, remaining: -1, maxDaily: -1 };
  }

  const row = data?.[0];
  return {
    allowed: row?.allowed ?? true,
    remaining: row?.remaining ?? -1,
    maxDaily: row?.max_daily ?? -1,
  };
}
```

**Integration into existing API routes (example: chat route):**

```typescript
// In src/app/api/chat/route.ts, after auth check:
if (user) {
  const usage = await checkUsage(supabase, user.id, "chat");
  if (!usage.allowed) {
    return new Response(
      JSON.stringify({
        error: "daily_limit_reached",
        message: "وصلت للحد اليومي للمحادثات",
        remaining: 0,
        maxDaily: usage.maxDaily,
      }),
      { status: 429 }
    );
  }
}
```

**Key design decisions:**
- `SECURITY DEFINER` on the RPC lets the function bypass RLS to increment counters server-side, while RLS on the table prevents client-side manipulation.
- Fail-open policy: if the usage check itself errors, allow the request rather than blocking students during exams. Log for monitoring.
- The `usage_date` column uses `date` type (not timestamptz), so counters naturally reset at midnight UTC. No cron job needed.
- The `usage_limits` table is edited directly in Supabase dashboard -- no redeployment needed to change limits.

### Pattern 2: In-Memory Rate Limiting in Middleware (No Redis)

**What:** IP-based rate limiting using an in-memory Map in Next.js middleware, focused on auth endpoints and API routes to prevent brute force and abuse.

**When:** Middleware runs on every matched request. Rate limit checks target specific path prefixes.

**Why in-memory, not Redis:** Vercel serverless functions are short-lived, but middleware runs at the Edge. On Vercel, Edge Middleware instances can persist across requests within the same region for a period. An in-memory Map provides reasonable protection against burst abuse. It is NOT a distributed rate limiter -- a determined attacker hitting different Edge regions could bypass it. But for a free student app launching in Sudan, this is sufficient. If abuse materializes, upgrade to Upstash later.

**Implementation approach:**

```typescript
// Rate limit state (lives in middleware Edge runtime memory)
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const entry = rateLimitMap.get(key);

  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxRequests - 1 };
  }

  if (entry.count >= maxRequests) {
    return { allowed: false, remaining: 0 };
  }

  entry.count++;
  return { allowed: true, remaining: maxRequests - entry.count };
}

// Periodic cleanup to prevent memory leaks
function cleanupRateLimitMap() {
  const now = Date.now();
  for (const [key, entry] of rateLimitMap) {
    if (now > entry.resetAt) rateLimitMap.delete(key);
  }
}
```

**Rate limit tiers in middleware:**

| Path prefix | Max requests | Window | Reason |
|-------------|-------------|--------|--------|
| `/api/auth` or `/auth/` | 5 | 15 min | Brute force protection (SEC-03) |
| `/api/chat` | 10 | 1 min | Prevent rapid-fire AI calls |
| `/api/quiz/generate` | 5 | 1 min | Prevent rapid-fire AI calls |
| `/api/guide/generate` | 5 | 1 min | Prevent rapid-fire AI calls |
| Everything else | 60 | 1 min | General DoS protection |

**Middleware chain order (updated `src/middleware.ts`):**

```
export async function middleware(request: NextRequest) {
  // 1. Rate limit check (IP-based, fast, no DB call)
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const rateCheck = getRateLimitForPath(request.nextUrl.pathname, ip);
  if (!rateCheck.allowed) {
    return new NextResponse(
      JSON.stringify({ error: "Too many requests" }),
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }

  // 2. Supabase auth session refresh (existing logic, unchanged)
  let supabaseResponse = NextResponse.next({ request });
  const supabase = createServerClient(...);
  const { data: { user } } = await supabase.auth.getUser();

  // 3. Auth redirects (existing logic, unchanged)
  if (isProtected && !user) { redirect to login }
  if (isAuthPage && user) { redirect to dashboard }

  return supabaseResponse;
}
```

### Pattern 3: Security Headers via next.config.js

**What:** Add HTTP security headers addressing SEC-07 from the audit. Use `next.config.js` `headers()` function rather than middleware `NextResponse.headers` because it applies to ALL responses (static assets, pages, API routes) without middleware overhead.

**Why next.config.js, not middleware:** Middleware only runs on matched routes. Security headers should apply universally -- including `_next/static` assets and images. The `headers()` config in `next.config.js` is applied by Vercel's CDN layer, covering everything.

```javascript
/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval'",  // Next.js needs unsafe-inline/eval
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              "font-src 'self' https://fonts.gstatic.com",
              "img-src 'self' data: blob:",
              "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
              "frame-ancestors 'none'",
            ].join("; "),
          },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
```

**CSP note:** Next.js App Router in production uses inline scripts for hydration, requiring `'unsafe-inline'` for `script-src`. A nonce-based CSP is possible but requires custom `_document` and middleware coordination that adds complexity. For this app's threat model (student study tool, not banking), `'unsafe-inline'` is an acceptable tradeoff. The CSP still blocks framing (clickjacking), external script injection, and limits connect-src to Supabase only.

### Pattern 4: Mobile Bottom Nav Fix (Sticky Positioning)

**What:** Fix the mobile bottom nav that disappears on scroll. The current layout uses `shrink-0` inside a flex column with `h-screen`, which should work -- but the bug is that the mobile bottom sheet overlay (`fixed inset-0 z-[60]`) and its backdrop interaction causes the nav to be pushed off-screen or hidden behind content when the virtual keyboard opens or page content scrolls within the main area.

**Current structure (simplified):**
```
div.h-screen.flex.flex-col
  header.shrink-0          -- fixed at top
  div.flex-1.overflow-hidden
    aside (desktop only)
    main.overflow-y-auto   -- scrollable content area
  nav.md:hidden.shrink-0   -- mobile bottom nav (SHOULD be pinned but isn't always)
```

**Root cause analysis:** The layout is structurally correct -- the outer `flex-col` with `h-screen` means `shrink-0` children (header, nav) stay put while `flex-1` takes remaining space. The likely bug sources are:

1. **Mobile browser chrome:** On iOS Safari and some Android browsers, the 100vh (`h-screen`) includes the URL bar height. When the URL bar collapses on scroll, the viewport shifts and the bottom nav can get pushed below the visible area.
2. **Virtual keyboard:** When the chat input gets focus, the keyboard pushes content up, potentially shifting the nav off-screen.
3. **Content overflow:** If a child page sets its own height/overflow that breaks the flex containment.

**Fix approach -- use `dvh` (dynamic viewport height):**

```css
/* In the authenticated layout wrapper */
.h-screen -> h-[100dvh]
```

The `dvh` unit accounts for mobile browser chrome changes (URL bar collapse/expand). This is the modern solution -- supported in all browsers since 2023. Combined with the existing flex-col + shrink-0 pattern, this pins the nav reliably.

**Additional safeguard -- explicit safe area inset:**

```tsx
// Bottom nav gets safe-area padding for devices with home indicators (iPhone)
<nav className="md:hidden shrink-0 glass border-t border-border z-50 pb-safe">
```

With a Tailwind utility:
```javascript
// tailwind.config.ts extend
theme: {
  extend: {
    padding: {
      safe: "env(safe-area-inset-bottom)",
    },
  },
}
```

**What NOT to do:**
- Do NOT change the nav to `fixed bottom-0`. The current flex-column architecture is correct and `fixed` positioning would require adding padding/margin to main content to prevent overlap, break RTL containment, and conflict with the mobile bottom sheet overlay.
- Do NOT add JavaScript scroll listeners to show/hide the nav. The issue is CSS viewport calculation, not scroll detection.

## Anti-Patterns to Avoid

### Anti-Pattern 1: Redis/Upstash for Rate Limiting at This Scale

**What:** Adding a paid Redis service (Upstash, Redis Cloud) for rate limiting.

**Why bad:** Project constraint is free launch. The user base is Sudanese Year 12 students -- hundreds to low thousands, not millions. In-memory rate limiting in Edge middleware + per-user Supabase counters is sufficient. Adding a paid dependency for rate limiting at this scale is over-engineering.

**Instead:** Use in-memory Map in middleware for IP-based burst protection. Use Supabase `daily_usage` table for per-user daily limits. Revisit if abuse patterns emerge post-launch.

### Anti-Pattern 2: Client-Side Usage Enforcement

**What:** Checking usage limits on the frontend and hiding UI elements when limit is reached.

**Why bad:** Client-side checks are trivially bypassed. A student who finds the API endpoint can call it directly, bypassing any frontend limit display.

**Instead:** Enforce limits server-side in API routes. The frontend should display remaining usage (fetched from server) as UX, but never as the enforcement point.

### Anti-Pattern 3: CSRF Tokens for API Routes Behind Supabase Auth

**What:** Implementing traditional CSRF token generation/validation for all API endpoints.

**Why this is nuanced:** The audit (SEC-01) flags missing CSRF on auth forms. However, the app uses Supabase Auth which handles auth via its own SDK (not raw form POSTs). The API routes use `supabase.auth.getUser()` which validates the auth token from cookies -- not a session cookie that a CSRF attack could ride.

**Actual risk:** The auth forms (login/signup) call `supabase.auth.signInWithPassword()` and `supabase.auth.signUp()` from client-side SDK. These go to Supabase's hosted auth endpoint (`https://<project>.supabase.co/auth/v1/`), not to the app's own API routes. CSRF on these forms would need to target Supabase's auth endpoint, which already has its own protections.

**What to actually do:**
- For the app's own API routes (`/api/chat`, `/api/quiz/generate`, etc.): Validate `Origin` or `Referer` header in middleware against the app's domain. This is simpler than CSRF tokens and effective against cross-origin form submissions.
- For auth: Supabase handles it. SEC-01 is a false positive in the context of Supabase Auth SDK usage.

```typescript
// In middleware, after rate limit check:
if (request.nextUrl.pathname.startsWith("/api/")) {
  const origin = request.headers.get("origin");
  const allowedOrigins = [
    process.env.NEXT_PUBLIC_SITE_URL || "https://dof3a.vercel.app",
    "http://localhost:3000",
  ];
  if (origin && !allowedOrigins.includes(origin)) {
    return new NextResponse(
      JSON.stringify({ error: "Forbidden" }),
      { status: 403 }
    );
  }
}
```

### Anti-Pattern 4: Putting Security Headers in Middleware

**What:** Setting security headers in `middleware.ts` by modifying `NextResponse.headers`.

**Why bad:** Middleware only runs on routes matching the `config.matcher` pattern. The current matcher excludes static assets (`_next/static`, images). Security headers like CSP, X-Frame-Options, and HSTS should apply to ALL responses.

**Instead:** Use `next.config.js` `headers()` which applies at the CDN/routing layer before middleware.

## Scalability Considerations

| Concern | At 100 users | At 10K users | At 1M users |
|---------|--------------|--------------|-------------|
| Usage tracking | Supabase table (fine) | Supabase table (fine, indexed) | Move to Redis or edge counter |
| Rate limiting | In-memory Map (fine) | In-memory Map (fine per Edge instance) | Distributed rate limiter (Upstash) |
| Daily usage cleanup | No cleanup needed (date column) | Periodic delete of old rows (monthly cron) | Partitioned table by date |
| Security headers | next.config.js (fine) | next.config.js (fine) | next.config.js (fine) |

## Build Order Implications

The three concerns have minimal dependencies on each other and can be built in parallel, but there is a logical ordering for integration testing:

1. **Security headers in next.config.js** -- Zero-risk, no code dependencies, instant value. Deploy first.
2. **Supabase tables + RPC function** -- Database migration must land before usage tracking code. Deploy the SQL migration early.
3. **Usage tracking helper (`src/lib/usage.ts`)** -- Depends on step 2 tables existing.
4. **Middleware updates (rate limiting + origin check)** -- Independent of usage tracking. Can be done in parallel with step 3.
5. **API route integration** -- Wire `checkUsage()` into chat, quiz/generate, guide/generate routes. Depends on step 3.
6. **Mobile nav fix** -- Pure CSS, independent of everything else. Can be done at any point.
7. **Frontend usage display** -- Show remaining usage to users. Depends on step 5 (API returning remaining counts).

**Critical path:** Steps 2 -> 3 -> 5 (database -> helper -> route integration) is the critical path for usage limits. Steps 1, 4, and 6 are independent and can be parallelized.

## Sources

- Existing codebase analysis: `src/middleware.ts`, `src/app/(authenticated)/layout.tsx`, `src/app/api/*/route.ts`, `supabase/schema.sql`, `next.config.js`
- Security audit: `dof3a-security-audit.html` (14 findings, SEC-01 through SEC-14)
- Project constraints: `.planning/PROJECT.md` (free launch, no Redis, tunable via Supabase dashboard)
- Confidence: HIGH -- all recommendations derived from reading the actual codebase and mapping solutions to existing patterns

---

*Architecture research: 2026-04-11*
