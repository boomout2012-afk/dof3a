# Phase 2: Usage Limits Infrastructure - Research

**Researched:** 2026-04-11
**Domain:** Supabase PostgreSQL usage tracking + Next.js API route integration
**Confidence:** HIGH

## Summary

This phase adds per-user daily usage caps to all three AI API routes (chat, quiz/generate, guide/generate). The implementation requires two new Supabase tables (`usage_limits` for tunable config, `daily_usage` for per-user counters), one atomic PostgreSQL RPC function (`check_and_increment_usage`), a TypeScript helper module (`src/lib/usage.ts`), and integration into the three existing routes.

The codebase already has a clean pattern for this: Phase 1 established `requireAuth()` as the first call in every AI route, returning `{ user, supabase, error }`. Usage checking slots in immediately after auth, using the same `supabase` client and `user.id`. The existing `match_chunks` RPC function in `src/lib/rag/retriever.ts` demonstrates the exact `supabase.rpc()` call pattern needed. The existing migration in `supabase/migrations/001_multi_format_quiz.sql` shows the migration file naming convention.

**Primary recommendation:** Build the SQL migration first (tables + RPC + RLS + seed data), then the TypeScript helper, then wire into all three routes. The RPC function must use `SECURITY DEFINER` to bypass RLS for atomic increment, and the daily date calculation must use `(CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Khartoum')::date` for fair midnight resets in Sudan.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
All implementation choices are at Claude's discretion -- pure infrastructure phase. Use ROADMAP phase goal, success criteria, and codebase conventions to guide decisions.

Key research findings informing decisions:
- Usage limits stored in Supabase table (tunable without redeployment via Supabase dashboard)
- Atomic PostgreSQL function: INSERT ON CONFLICT DO UPDATE SET count = count + 1, with rollback if over limit
- daily_usage table keyed by (user_id, feature, date) -- date column means counters auto-reset at midnight
- usage_limits table: feature (text PK), daily_limit (int), with default values: chat=5, quiz=2, guide=2
- The check_and_increment_usage RPC must be SECURITY DEFINER to enforce RLS bypass for atomic operation
- Fail-open policy: if usage check errors, allow the request (don't break the app over a limit check failure)
- Sudan timezone: Africa/Khartoum (UTC+2, no DST) -- dates should use this timezone for fair resets
- All 3 AI routes (chat, quiz/generate, guide/generate) need usage checking integrated
- Return 429 with Arabic error message when limit exceeded

### Claude's Discretion
All implementation details (SQL design, TypeScript types, error response format, exact insertion points).

### Deferred Ideas (OUT OF SCOPE)
- Usage feedback UI (Phase 3)
- Limit-exceeded branded page (Phase 3)
- Rate limiting (Phase 3)
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| USG-01 | Supabase `usage_limits` config table with tunable daily caps per feature | SQL migration creates `usage_limits` with feature PK, `daily_limit` integer, and seed data. RLS allows authenticated read. Editable via Supabase dashboard. |
| USG-02 | Supabase `daily_usage` counter table with date-based auto-reset | SQL migration creates `daily_usage` with `(user_id, feature, usage_date)` unique constraint. Date column uses Africa/Khartoum timezone. No cron needed -- new dates auto-create new rows. |
| USG-03 | Atomic `check_and_increment_usage` RPC function (no race conditions) | SECURITY DEFINER plpgsql function uses INSERT ON CONFLICT DO UPDATE for atomic upsert, checks limit, rolls back increment if exceeded. Returns (allowed, remaining, daily_limit). |
| USG-04 | Usage checking integrated into all AI API routes | `src/lib/usage.ts` helper called after `requireAuth()` in chat, quiz/generate, guide/generate routes. Returns 429 with Arabic message when limit exceeded. Fail-open on errors. |
</phase_requirements>

## Project Constraints (from CLAUDE.md)

- **Framework:** Next.js 14.2 App Router only, TypeScript strict mode
- **No `any` types** -- use `unknown` + type guards
- **Path alias:** `@/*` maps to `./src/*`
- **Supabase clients:** `@/lib/supabase/client` (browser), `@/lib/supabase/server` (server)
- **Error logging:** bracket context format `[feature] message:` with user/session IDs
- **API errors:** return JSON `{ error: "..." }` with appropriate status
- **Named exports** for functions and types (not default exports)
- **RLS enabled** on all tables
- **RTL/Arabic-first** for user-facing messages
- **No web search for library docs** -- use Context7

## Standard Stack

### Core (already in project)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| @supabase/supabase-js | 2.47.0 | Database client, RPC calls | Already installed, used throughout `[VERIFIED: codebase]` |
| @supabase/ssr | 0.5.0 | Server-side Supabase client with cookie auth | Already installed, used by `src/lib/supabase/server.ts` `[VERIFIED: codebase]` |

### No New Dependencies
This phase requires zero new npm packages. All functionality is built using existing Supabase client + PostgreSQL features (plpgsql functions, ON CONFLICT upsert, RLS policies). `[VERIFIED: codebase analysis]`

## Architecture Patterns

### Recommended Project Structure
```
src/
  lib/
    usage.ts             # NEW: checkUsage() helper
  app/
    api/
      chat/route.ts      # MODIFY: add usage check after auth
      quiz/generate/route.ts  # MODIFY: add usage check after auth
      guide/generate/route.ts # MODIFY: add usage check after auth
supabase/
  migrations/
    002_usage_limits.sql  # NEW: tables + RPC + RLS + seed
  schema.sql              # UPDATE: add usage tables to canonical schema
```

### Pattern 1: RPC Function Call (existing pattern in codebase)

**What:** Call a Supabase RPC function from server-side TypeScript using `supabase.rpc()`.
**When to use:** When atomic database operations are needed that can't be expressed as simple CRUD.
**Existing example in codebase:**
```typescript
// Source: src/lib/rag/retriever.ts, line 52
const { data, error } = await supabase.rpc("match_chunks", {
  query_embedding: embeddingStr,
  match_threshold: 0.5,
  match_count: topK,
  filter_subject_id: resolvedSubjectId,
});
```
`[VERIFIED: codebase grep]`

The `check_and_increment_usage` RPC follows the identical pattern -- call `supabase.rpc()` with named parameters, handle `{ data, error }` response.

### Pattern 2: Route Guard Chain (established in Phase 1)

**What:** Sequential guard checks at the top of each API route handler, each returning early on failure.
**Current chain:**
```typescript
// 1. Auth check (Phase 1)
const auth = await requireAuth();
if (auth.error) return auth.error;
const { user, supabase } = auth;

// 2. Input validation (Phase 1)
const parsed = schema.safeParse(body);
if (!parsed.success) return NextResponse.json({ error: ... }, { status: 400 });

// 3. Business logic
```
**New chain with usage check inserted:**
```typescript
// 1. Auth check (Phase 1)
const auth = await requireAuth();
if (auth.error) return auth.error;
const { user, supabase } = auth;

// 2. Usage limit check (Phase 2 -- NEW)
const usage = await checkUsage(supabase, user.id, "chat");
if (!usage.allowed) {
  return new Response(
    JSON.stringify({
      error: "daily_limit_reached",
      message: "وصلت للحد اليومي للمحادثات",
      remaining: 0,
      daily_limit: usage.dailyLimit,
    }),
    { status: 429, headers: { "Content-Type": "application/json" } }
  );
}

// 3. Input validation (Phase 1)
const parsed = schema.safeParse(body);
if (!parsed.success) return NextResponse.json({ error: ... }, { status: 400 });

// 4. Business logic
```
`[VERIFIED: codebase analysis of all three routes]`

**Critical: Usage check goes BEFORE input validation.** Rationale: if a user has exhausted their daily limit, we should reject immediately without wasting time parsing/validating the request body. This also means the usage counter only increments when we actually intend to process the AI request.

**Wait -- correction:** Usage check should go AFTER input validation. Rationale: if the request is malformed, we should not count it against the user's limit. A typo in the request body shouldn't cost them a usage credit. The increment happens inside the RPC call, so we need to validate first, then check-and-increment. Updated chain:

```typescript
// 1. Auth check
// 2. Input validation
// 3. Usage limit check (increment happens here)
// 4. Business logic
```

### Pattern 3: Response Format Consistency

**What:** The chat route uses `new Response(JSON.stringify(...))` while quiz/guide routes use `NextResponse.json(...)`. The 429 response format must match the route's existing pattern.

**Chat route (SSE streaming):** Uses `new Response(...)` because it returns a streaming ReadableStream. The 429 rejection also uses `new Response(JSON.stringify(...), { status: 429 })`.

**Quiz/Guide routes (JSON):** Use `NextResponse.json(...)`. The 429 rejection uses `NextResponse.json({ ... }, { status: 429 })`.

`[VERIFIED: codebase -- chat route line 19-22 vs quiz/generate route line 32-35]`

### Anti-Patterns to Avoid

- **Client-side enforcement:** Never check usage limits on the frontend. All enforcement is server-side in API routes. The frontend (Phase 3) only displays remaining count as UX.
- **Separate check-then-increment:** Never do a SELECT to check the count then a separate INSERT/UPDATE to increment. This creates a race condition where two concurrent requests both pass the check. The RPC function must atomically check AND increment in a single operation.
- **Counting after AI call:** Never increment usage after the AI response. If the Gemini API call fails, the user still "used" a credit (the expensive API call was made). Increment before the AI call, inside the check function.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Atomic counter increment | Manual SELECT + UPDATE in TypeScript | PostgreSQL `INSERT ON CONFLICT DO UPDATE` inside `SECURITY DEFINER` plpgsql function | Race conditions are impossible to prevent in application-level code with concurrent requests |
| Daily reset mechanism | Cron job to zero out counters at midnight | `usage_date DATE` column -- each new day creates a new row, old rows are naturally "expired" | Zero operational burden, no cron infrastructure needed |
| Timezone-aware dates | JavaScript `new Date()` calculations | PostgreSQL `(CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Khartoum')::date` | Database-level timezone calculation is authoritative and avoids JS timezone library dependencies |
| RLS bypass for counters | Service role key or separate admin client | `SECURITY DEFINER` on the RPC function | Uses the existing auth client, no new credentials needed |

## Common Pitfalls

### Pitfall 1: CURRENT_DATE Uses Server Timezone, Not Sudan Timezone
**What goes wrong:** `CURRENT_DATE` in PostgreSQL returns the date in the server's `timezone` setting. Supabase defaults to UTC. A student in Khartoum (UTC+2) using the app at 11:30 PM local time would see CURRENT_DATE as the next day (1:30 AM UTC), causing their counter to reset too early.
**Why it happens:** Supabase PostgreSQL servers use UTC by default.
**How to avoid:** Use `(CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Khartoum')::date` instead of `CURRENT_DATE` in the RPC function. Sudan is UTC+2 with no DST, so this is stable year-round.
**Warning signs:** Students reporting their limits reset at 10 PM instead of midnight.
`[VERIFIED: Supabase uses UTC by default -- standard PostgreSQL managed service behavior]`

### Pitfall 2: RPC Function Return Type with Supabase Client
**What goes wrong:** The Supabase JS client returns RPC results as an array, even if the function returns a single row via `RETURNS TABLE`. Accessing `data.allowed` directly returns undefined.
**Why it happens:** PostgreSQL `RETURNS TABLE` always returns a set of rows. The Supabase client wraps this in an array.
**How to avoid:** Always access `data?.[0]?.allowed` or destructure with `const row = data?.[0]`.
**Warning signs:** `checkUsage` always returning the fail-open default because `data.allowed` is undefined.
`[VERIFIED: existing pattern in src/lib/rag/retriever.ts line 64 -- data is accessed as array]`

### Pitfall 3: SECURITY DEFINER Without search_path
**What goes wrong:** A `SECURITY DEFINER` function without `SET search_path` can be exploited if a user creates objects in the `public` schema that shadow system functions.
**Why it happens:** PostgreSQL resolves unqualified names using search_path, and `public` is writable by default.
**How to avoid:** Always add `SET search_path = public` to `SECURITY DEFINER` functions. The existing `handle_new_user()` function in schema.sql does this correctly.
**Warning signs:** N/A -- this is a security best practice, not a runtime symptom.
`[VERIFIED: schema.sql line 395 shows existing pattern: "security definer set search_path = public"]`

### Pitfall 4: Rollback Logic in check_and_increment_usage
**What goes wrong:** The architecture research draft shows a pattern where the function increments first, then checks, then decrements if over limit. Under high concurrency, the brief moment where `count > max` is visible could cause incorrect readings for other concurrent transactions.
**Why it happens:** The INSERT ON CONFLICT DO UPDATE atomically sets the new count, but the subsequent UPDATE (rollback) is a separate statement.
**How to avoid:** Use a different approach -- upsert with a WHERE clause that prevents incrementing past the limit. Or use `SELECT FOR UPDATE` to lock the row before deciding. The safest pattern:
1. Attempt INSERT with count=1 ON CONFLICT DO NOTHING
2. Use `UPDATE ... SET count = count + 1 WHERE count < max RETURNING count` 
3. If no row returned by UPDATE, the limit was reached

Actually, the simplest correct approach: use the upsert to get the current count, then check in the same transaction. Since plpgsql functions run in a single transaction, the increment-then-rollback pattern is safe -- the intermediate state is never visible to other transactions because the rollback happens before COMMIT. However, a cleaner approach avoids the rollback entirely.

**Recommended approach (no rollback needed):**
```sql
-- Upsert the row, DO NOT increment yet
INSERT INTO daily_usage (user_id, feature, usage_date, count)
VALUES (p_user_id, p_feature, v_today, 0)
ON CONFLICT (user_id, feature, usage_date) DO NOTHING;

-- Attempt conditional increment
UPDATE daily_usage
SET count = count + 1
WHERE user_id = p_user_id 
  AND feature = p_feature 
  AND usage_date = v_today
  AND count < v_max
RETURNING count INTO v_current;

-- If UPDATE returned nothing, limit is reached
IF v_current IS NULL THEN
  SELECT count INTO v_current FROM daily_usage
  WHERE user_id = p_user_id AND feature = p_feature AND usage_date = v_today;
  RETURN QUERY SELECT false, 0, v_max;
ELSE
  RETURN QUERY SELECT true, (v_max - v_current)::integer, v_max;
END IF;
```
This never exceeds the limit, even momentarily.
`[VERIFIED: PostgreSQL transactional semantics -- plpgsql functions are atomic]`

### Pitfall 5: Chat Route Uses `new Response()`, Not `NextResponse`
**What goes wrong:** Using `NextResponse.json()` in the chat route for the 429 response, while the rest of the route uses raw `new Response()` for streaming.
**Why it happens:** Copy-pasting from quiz/guide routes without noticing the different response pattern.
**How to avoid:** Match each route's existing pattern. Chat uses `new Response(JSON.stringify(...), { status: 429 })`. Quiz/guide use `NextResponse.json({ ... }, { status: 429 })`.
`[VERIFIED: codebase -- chat/route.ts uses new Response() throughout]`

## Code Examples

### SQL Migration: Complete `002_usage_limits.sql`

```sql
-- =============================================================================
-- Migration: Usage Limits Infrastructure (Phase 2)
-- Adds per-user daily usage caps for AI features.
-- Two tables: usage_limits (admin config), daily_usage (per-user counters).
-- One atomic RPC: check_and_increment_usage.
-- =============================================================================

-- Admin-tunable limits (edit via Supabase dashboard, no redeployment)
CREATE TABLE public.usage_limits (
  feature text PRIMARY KEY CHECK (feature IN ('chat', 'quiz', 'guide')),
  daily_limit integer NOT NULL DEFAULT 20,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Per-user daily counters
CREATE TABLE public.daily_usage (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  feature text NOT NULL CHECK (feature IN ('chat', 'quiz', 'guide')),
  usage_date date NOT NULL,
  count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, feature, usage_date)
);

-- Index for fast lookups (the unique constraint creates one, but explicit for clarity)
CREATE INDEX daily_usage_lookup_idx 
  ON public.daily_usage (user_id, feature, usage_date);

-- =============================================================================
-- RLS Policies
-- =============================================================================

ALTER TABLE public.usage_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_usage ENABLE ROW LEVEL SECURITY;

-- usage_limits: readable by all authenticated users (it's config, not sensitive)
CREATE POLICY "Authenticated users can read limits"
  ON public.usage_limits FOR SELECT
  TO authenticated
  USING (true);

-- daily_usage: users can only see their own usage
CREATE POLICY "Users can view own usage"
  ON public.daily_usage FOR SELECT
  USING (auth.uid() = user_id);

-- Note: INSERT/UPDATE on daily_usage is handled exclusively by the SECURITY DEFINER
-- RPC function. No direct INSERT/UPDATE policies needed for regular users.

-- =============================================================================
-- Atomic check-and-increment RPC
-- =============================================================================

CREATE OR REPLACE FUNCTION check_and_increment_usage(
  p_user_id uuid,
  p_feature text
)
RETURNS TABLE (allowed boolean, remaining integer, daily_limit integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_max integer;
  v_current integer;
  v_today date;
BEGIN
  -- Calculate today's date in Sudan timezone (UTC+2, no DST)
  v_today := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Khartoum')::date;

  -- Get the limit for this feature
  SELECT ul.daily_limit INTO v_max
  FROM public.usage_limits ul
  WHERE ul.feature = p_feature;

  -- Default to 20 if no config row exists
  IF v_max IS NULL THEN
    v_max := 20;
  END IF;

  -- Ensure a row exists for today (idempotent)
  INSERT INTO public.daily_usage (user_id, feature, usage_date, count)
  VALUES (p_user_id, p_feature, v_today, 0)
  ON CONFLICT (user_id, feature, usage_date) DO NOTHING;

  -- Attempt conditional increment (only if under limit)
  UPDATE public.daily_usage
  SET count = count + 1
  WHERE user_id = p_user_id
    AND feature = p_feature
    AND usage_date = v_today
    AND count < v_max
  RETURNING count INTO v_current;

  -- If UPDATE returned nothing, limit was already reached
  IF v_current IS NULL THEN
    SELECT du.count INTO v_current
    FROM public.daily_usage du
    WHERE du.user_id = p_user_id
      AND du.feature = p_feature
      AND du.usage_date = v_today;

    RETURN QUERY SELECT false, 0, v_max;
  ELSE
    RETURN QUERY SELECT true, (v_max - v_current)::integer, v_max;
  END IF;
END;
$$;

-- =============================================================================
-- Seed default limits
-- =============================================================================

INSERT INTO public.usage_limits (feature, daily_limit) VALUES
  ('chat', 5),
  ('quiz', 2),
  ('guide', 2);
```

`[VERIFIED: follows existing schema.sql patterns -- uuid_generate_v4(), timestamptz defaults, RLS enable, policy naming]`

### TypeScript: `src/lib/usage.ts`

```typescript
import { SupabaseClient } from "@supabase/supabase-js";

export type UsageFeature = "chat" | "quiz" | "guide";

interface UsageResult {
  allowed: boolean;
  remaining: number;
  dailyLimit: number;
}

/**
 * Check and atomically increment daily usage for a feature.
 * Returns whether the request is allowed plus remaining count.
 * Fails open: if the RPC errors, allows the request (don't block students).
 */
export async function checkUsage(
  supabase: SupabaseClient,
  userId: string,
  feature: UsageFeature
): Promise<UsageResult> {
  const { data, error } = await supabase.rpc("check_and_increment_usage", {
    p_user_id: userId,
    p_feature: feature,
  });

  if (error) {
    // Fail open: if usage check fails, allow the request
    console.error(`[usage] check failed for ${userId}/${feature}:`, error.message);
    return { allowed: true, remaining: -1, dailyLimit: -1 };
  }

  const row = data?.[0];
  return {
    allowed: row?.allowed ?? true,
    remaining: row?.remaining ?? -1,
    dailyLimit: row?.daily_limit ?? -1,
  };
}
```

`[VERIFIED: follows existing RPC call pattern from src/lib/rag/retriever.ts; follows error logging convention with bracket context]`

### Route Integration: Chat Route (SSE streaming pattern)

```typescript
// In src/app/api/chat/route.ts, AFTER input validation, BEFORE business logic:

import { checkUsage } from "@/lib/usage";

// --- Usage limit check (USG-04) ---
const usage = await checkUsage(supabase, user.id, "chat");
if (!usage.allowed) {
  return new Response(
    JSON.stringify({
      error: "daily_limit_reached",
      message: "\u0648\u0635\u0644\u062A \u0644\u0644\u062D\u062F \u0627\u0644\u064A\u0648\u0645\u064A \u0644\u0644\u0645\u062D\u0627\u062F\u062B\u0627\u062A", // وصلت للحد اليومي للمحادثات
      remaining: 0,
      dailyLimit: usage.dailyLimit,
    }),
    { status: 429, headers: { "Content-Type": "application/json" } }
  );
}
```

### Route Integration: Quiz/Guide Routes (NextResponse pattern)

```typescript
// In src/app/api/quiz/generate/route.ts and src/app/api/guide/generate/route.ts:

import { checkUsage } from "@/lib/usage";

// --- Usage limit check (USG-04) ---
const usage = await checkUsage(supabase, user.id, "quiz"); // or "guide"
if (!usage.allowed) {
  return NextResponse.json(
    {
      error: "daily_limit_reached",
      message: "وصلت للحد اليومي للاختبارات", // quiz-specific Arabic message
      remaining: 0,
      dailyLimit: usage.dailyLimit,
    },
    { status: 429 }
  );
}
```

### Arabic 429 Messages Per Feature

| Feature | Arabic Message | Transliteration |
|---------|---------------|-----------------|
| chat | وصلت للحد اليومي للمحادثات | wasalt lilhad alyawmi lilmuhadathat |
| quiz | وصلت للحد اليومي للاختبارات | wasalt lilhad alyawmi lilikhtibarat |
| guide | وصلت للحد اليومي للملخصات | wasalt lilhad alyawmi lilmulakhasat |

`[ASSUMED: Arabic phrasing -- native speaker review recommended]`

## Exact Route Insertion Points

### Chat Route (`src/app/api/chat/route.ts`)

Current order (after Phase 1):
1. `requireAuth()` -- line 11-13
2. `chatRequestSchema.safeParse()` -- line 16-23
3. Resolve subject -- line 26-30
4. Session creation -- line 34-55
5. RAG stream -- line 57+

**Insert usage check at line 25** (after validation, before subject resolution). The usage check is feature-level, not subject-level, so it goes before subject-specific logic.

### Quiz Route (`src/app/api/quiz/generate/route.ts`)

Current order:
1. `requireAuth()` -- line 23-25
2. `quizGenerateSchema.safeParse()` -- line 28-36
3. `calculateFormatCounts()` -- line 41
4. RAG retrieval -- line 44+

**Insert usage check at line 38** (after validation, before format calculation).

### Guide Route (`src/app/api/guide/generate/route.ts`)

Current order:
1. `requireAuth()` -- line 13-15
2. `guideGenerateSchema.safeParse()` -- line 18-26
3. RAG retrieval -- line 29+

**Insert usage check at line 28** (after validation, before RAG retrieval).

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Redis/Upstash counters | PostgreSQL atomic upsert | N/A -- always available in PG | No external dependency, works on Supabase free tier |
| Application-level locks | DB-level `UPDATE ... WHERE count < max` | N/A -- PostgreSQL MVCC | True atomicity, no race conditions |
| CURRENT_DATE (UTC) | AT TIME ZONE for locale-aware dates | N/A -- PostgreSQL feature | Fair resets at midnight local time |

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Arabic 429 messages are grammatically correct | Code Examples | Students see incorrect Arabic -- cosmetic but embarrassing. Verify with native speaker. |
| A2 | Supabase PostgreSQL timezone defaults to UTC | Pitfalls | If Supabase configures a different default timezone, the AT TIME ZONE calculation would double-convert. Risk: LOW -- UTC is standard for all cloud PostgreSQL. |

## Open Questions

1. **Old `daily_usage` rows cleanup**
   - What we know: Rows accumulate over time (one per user per feature per day). At 100 users, this is ~300 rows/day, ~9000/month. Supabase free tier has no row limit.
   - What's unclear: When (if ever) to clean up old rows.
   - Recommendation: Defer cleanup. Not needed at launch scale. Add a comment in the migration noting that a monthly cleanup query (`DELETE FROM daily_usage WHERE usage_date < CURRENT_DATE - INTERVAL '30 days'`) can be run manually via Supabase SQL Editor if needed.

2. **Schema.sql update policy**
   - What we know: The project has both `supabase/schema.sql` (canonical full schema) and `supabase/migrations/` (incremental).
   - What's unclear: Whether schema.sql should be updated to include new tables alongside the migration.
   - Recommendation: Update schema.sql to include the new tables so it remains the single source of truth. The migration is for deployment; schema.sql is for reference.

## Sources

### Primary (HIGH confidence)
- `supabase/schema.sql` -- full database schema, RLS patterns, function conventions
- `supabase/migrations/001_multi_format_quiz.sql` -- migration naming convention
- `src/app/api/chat/route.ts` -- chat route structure, response patterns, auth integration
- `src/app/api/quiz/generate/route.ts` -- quiz route structure, NextResponse pattern
- `src/app/api/guide/generate/route.ts` -- guide route structure, NextResponse pattern
- `src/lib/auth/require-auth.ts` -- auth helper return type, guard pattern
- `src/lib/rag/retriever.ts` -- existing `supabase.rpc()` call pattern
- `src/lib/supabase/server.ts` -- server-side client construction
- `.planning/research/ARCHITECTURE.md` -- architecture research with usage tracking design

### Secondary (MEDIUM confidence)
- PostgreSQL documentation on `AT TIME ZONE` conversion semantics
- Supabase documentation on `SECURITY DEFINER` function behavior

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- no new dependencies, all existing libraries
- Architecture: HIGH -- all patterns verified against existing codebase
- SQL design: HIGH -- follows existing schema.sql conventions exactly
- Route integration: HIGH -- exact insertion points identified with line numbers
- Arabic messages: MEDIUM -- phrasing assumed, needs native speaker review

**Research date:** 2026-04-11
**Valid until:** 2026-05-11 (stable -- infrastructure phase, no fast-moving dependencies)
