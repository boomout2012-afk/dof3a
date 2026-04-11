# Phase 2: Usage Limits Infrastructure - Context

**Gathered:** 2026-04-11
**Status:** Ready for planning
**Mode:** Auto-generated (infrastructure phase — discuss skipped)

<domain>
## Phase Boundary

Create the database infrastructure and application logic for per-user daily usage limits. Two new Supabase tables (usage_limits config table with tunable caps, daily_usage counter table with date-based auto-reset), an atomic check_and_increment_usage RPC function that prevents race conditions, and a src/lib/usage.ts helper that all AI API routes call before processing requests. Return 429 when daily cap is reached.

</domain>

<decisions>
## Implementation Decisions

### Claude's Discretion
All implementation choices are at Claude's discretion — pure infrastructure phase. Use ROADMAP phase goal, success criteria, and codebase conventions to guide decisions.

Key research findings to inform decisions:
- Usage limits stored in Supabase table (tunable without redeployment via Supabase dashboard)
- Atomic PostgreSQL function: INSERT ON CONFLICT DO UPDATE SET count = count + 1, with rollback if over limit
- daily_usage table keyed by (user_id, feature, date) — date column means counters auto-reset at midnight
- usage_limits table: feature (text PK), daily_limit (int), with default values: chat=5, quiz=2, guide=2
- The check_and_increment_usage RPC must be SECURITY DEFINER to enforce RLS bypass for atomic operation
- Fail-open policy: if usage check errors, allow the request (don't break the app over a limit check failure)
- Sudan timezone: Africa/Khartoum (UTC+2, no DST) — dates should use this timezone for fair resets
- All 3 AI routes (chat, quiz/generate, guide/generate) need usage checking integrated
- Return 429 with Arabic error message when limit exceeded

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/lib/supabase/server.ts` — Server-side Supabase client
- `src/lib/auth/require-auth.ts` — Auth helper (created in Phase 1)
- All AI routes now have auth enforcement (Phase 1)

### Established Patterns
- Supabase migrations in `supabase/` directory
- API routes use requireAuth() at the top, then process request
- RLS enabled on all tables

### Integration Points
- `src/app/api/chat/route.ts` — Add usage check after auth, before AI processing
- `src/app/api/quiz/generate/route.ts` — Add usage check after auth
- `src/app/api/guide/generate/route.ts` — Add usage check after auth
- `supabase/migrations/` — New migration for tables + RPC function

</code_context>

<specifics>
## Specific Ideas

Default daily limits per user decision: chat=5, quiz=2, guide=2 (tunable via Supabase dashboard).

</specifics>

<deferred>
## Deferred Ideas

- Usage feedback UI (Phase 3)
- Limit-exceeded branded page (Phase 3)
- Rate limiting (Phase 3)

</deferred>
