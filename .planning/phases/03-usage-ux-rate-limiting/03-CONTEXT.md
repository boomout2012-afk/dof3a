# Phase 3: Usage UX & Rate Limiting - Context

**Gathered:** 2026-04-11
**Status:** Ready for planning
**Mode:** Auto-generated (autonomous)

<domain>
## Phase Boundary

Build the student-facing usage experience and IP-based rate limiting. Students see remaining daily credits on dashboard and AI pages. When limits are exceeded, a branded Arabic page explains the limit and reset time. Rapid repeated requests get throttled at the IP level. Password creation enforces strength rules.

</domain>

<decisions>
## Implementation Decisions

### Usage Feedback UI
- Show remaining credits (chat/quiz/guide) on dashboard and before each AI feature
- Use existing design system: sand-400 accent, bg-card surfaces, Cairo/Tajawal fonts
- Credits display should be compact — a small bar or counter, not a full page section
- Fetch remaining credits via a new API endpoint or include in existing responses

### Limit-Exceeded Page
- Branded Arabic page shown when 429 is returned
- Show which feature hit the limit and when it resets (midnight Sudan time)
- Design consistent with existing dark theme (bg, bg-raised, sand-400 accent)
- Should feel encouraging, not punitive — "عُد غداً" (come back tomorrow)

### Rate Limiting
- IP-based rate limiting via @vercel/firewall on auth and AI routes
- Research suggested this is free on Vercel Hobby plan (1 rule, 1M requests/month)
- Alternatively, use in-memory Map in middleware if @vercel/firewall doesn't work

### Password Strength
- Sync password validation with Supabase auth settings
- Don't add complex rules (frustrates Arabic mobile keyboard users)
- Minimum length enforcement is sufficient

### Claude's Discretion
- Exact UI component structure and placement
- Credits API endpoint design (new endpoint vs piggyback on existing)
- Rate limiting thresholds and window sizes
- Password strength display pattern

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/lib/usage.ts` — checkUsage() helper (Phase 2)
- `src/components/dashboard/` — existing dashboard components
- `src/components/ui/` — shared UI components
- `src/contexts/UserProfileContext.tsx` — user context provider
- Design tokens in tailwind.config.ts (sand-400, teal-500, bg-card, etc.)

### Established Patterns
- RTL-first layout (dir="rtl", lang="ar")
- Cairo for headings, Tajawal for body text
- Dark theme with warm sand accents
- Feature-grouped components

### Integration Points
- Dashboard page: show credits summary
- Chat/quiz/guide pages: show remaining credits before use
- Middleware: add rate limiting
- Auth signup: password strength

</code_context>

<specifics>
## Specific Ideas

Default limits: chat=5, quiz=2, guide=2 per day. Already seeded in Supabase.

</specifics>

<deferred>
## Deferred Ideas

None — all requirements in scope.

</deferred>
