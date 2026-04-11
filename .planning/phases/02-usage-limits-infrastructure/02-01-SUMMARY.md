---
phase: 02-usage-limits-infrastructure
plan: 01
subsystem: usage-tracking
tags: [supabase, postgresql, rpc, rls, usage-limits, typescript]
dependency_graph:
  requires: []
  provides: [usage_limits_table, daily_usage_table, check_and_increment_usage_rpc, checkUsage_helper]
  affects: [supabase/schema.sql]
tech_stack:
  added: []
  patterns: [SECURITY_DEFINER_RPC, atomic_conditional_update, fail_open_error_handling]
key_files:
  created:
    - supabase/migrations/002_usage_limits.sql
    - src/lib/usage.ts
  modified:
    - supabase/schema.sql
decisions:
  - "Africa/Khartoum timezone for daily reset (UTC+2, no DST) -- fair midnight for Sudanese students"
  - "Conditional UPDATE with WHERE count < v_max prevents exceeding limits even under concurrency"
  - "Fail-open error handling: RPC failures allow requests rather than blocking students"
  - "No INSERT/UPDATE RLS on daily_usage -- all writes go through SECURITY DEFINER RPC"
metrics:
  duration: 3m
  completed: "2026-04-11T20:55:09Z"
  tasks_completed: 2
  tasks_total: 2
  files_created: 2
  files_modified: 1
---

# Phase 02 Plan 01: Usage Limits Database Infrastructure Summary

Atomic PostgreSQL RPC with conditional increment (count < v_max) for per-user daily usage caps, plus TypeScript helper with fail-open error handling.

## What Was Built

### Task 1: SQL Migration (002_usage_limits.sql)

Created the complete usage limits infrastructure in a single migration file:

- **usage_limits** config table: `feature text PRIMARY KEY` with CHECK constraint for chat/quiz/guide, `daily_limit integer` defaulting to 20, editable via Supabase dashboard
- **daily_usage** counter table: `(user_id, feature, usage_date)` unique constraint enables date-based auto-reset with no cron needed
- **check_and_increment_usage** RPC: SECURITY DEFINER function with `SET search_path = public`, uses `(CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Khartoum')::date` for Sudan-local midnight reset, atomic conditional `UPDATE ... WHERE count < v_max` prevents exceeding limits
- **RLS policies**: Authenticated read on limits config, user-only read on daily_usage, no direct write policies (writes via RPC only)
- **Seed data**: chat=5, quiz=2, guide=2
- **Canonical schema.sql** updated with both table definitions and RLS policies

### Task 2: TypeScript Usage Helper (src/lib/usage.ts)

Created the client-side helper module:

- Exports `UsageFeature` type (`"chat" | "quiz" | "guide"`) and `checkUsage()` async function
- Calls `supabase.rpc("check_and_increment_usage", { p_user_id, p_feature })` following existing codebase RPC pattern
- Accesses result as `data?.[0]` (Supabase returns array for RETURNS TABLE functions)
- Maps snake_case `daily_limit` from PostgreSQL to camelCase `dailyLimit` in TypeScript
- Fail-open: on RPC error, logs with `[usage]` context and returns `allowed: true`
- Zero `any` types, named exports only, type-only `SupabaseClient` import

## Commits

| Task | Commit | Message |
|------|--------|---------|
| 1 | b54770c | feat(02-01): create usage limits SQL migration with tables, RPC, RLS, and seed data |
| 2 | 408279d | feat(02-01): create TypeScript usage helper with fail-open error handling |

## Verification Results

All acceptance criteria passed:

- Migration creates both tables with correct constraints
- RPC uses SECURITY DEFINER with SET search_path = public
- Africa/Khartoum timezone used for daily date calculation
- ON CONFLICT DO NOTHING for idempotent upsert
- Conditional increment with count < v_max
- RLS enabled on both tables (2 ENABLE ROW LEVEL SECURITY statements)
- Seed data: chat=5, quiz=2, guide=2
- schema.sql contains usage_limits references (4 occurrences)
- TypeScript compiles with 0 errors (npx tsc --noEmit --skipLibCheck)
- No `any` types in usage.ts

## Deviations from Plan

None -- plan executed exactly as written.

## Known Stubs

None -- all functionality is complete and wired. The checkUsage helper is ready for route integration in Plan 02-02.

## Threat Model Compliance

All mitigations from the plan's threat model were implemented:

| Threat ID | Mitigation | Status |
|-----------|-----------|--------|
| T-02-01 | SECURITY DEFINER with SET search_path = public | Implemented in RPC function |
| T-02-02 | No direct INSERT/UPDATE RLS policies on daily_usage | Implemented -- writes only via RPC |
| T-02-05 | Atomic conditional UPDATE with WHERE count < v_max | Implemented -- counter never exceeds limit |
| T-02-06 | p_user_id comes from server-side auth via checkUsage() | Implemented -- userId parameter in helper |

## Self-Check: PASSED

- FOUND: supabase/migrations/002_usage_limits.sql
- FOUND: src/lib/usage.ts
- FOUND: supabase/schema.sql (modified)
- FOUND: b54770c (Task 1 commit)
- FOUND: 408279d (Task 2 commit)
