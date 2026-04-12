# Roadmap: Dof3a Launch Hardening

## Overview

Harden Dof3a for public launch by patching the critical middleware bypass, locking down anonymous AI access, adding tunable usage limits to protect API costs, applying security headers and content safety fixes, and polishing UX. Five phases in strict dependency order: the CVE patch and auth lockdown must land first because usage limits are meaningless without authenticated endpoints, and everything else layers on top.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [ ] **Phase 1: CVE Patch & API Auth Lockdown** - Patch Next.js middleware bypass and enforce authentication on all AI endpoints
- [ ] **Phase 2: Usage Limits Infrastructure** - Database tables, atomic RPC, and route-level usage checking
- [ ] **Phase 3: Usage UX & Rate Limiting** - Student-facing usage feedback, limit-exceeded page, IP throttling, password strength
- [ ] **Phase 4: Security Headers & Content Safety** - HTTP security headers, CSP report-only, XSS fix, prompt injection guardrails
- [ ] **Phase 5: UX Polish & Launch Readiness** - Mobile navbar fix, 404 page, robots.txt, privacy policy

## Phase Details

### Phase 1: CVE Patch & API Auth Lockdown
**Goal**: All AI endpoints are inaccessible to unauthenticated users and the known middleware auth bypass is eliminated
**Depends on**: Nothing (first phase)
**Requirements**: SEC-P01, API-01, API-02, API-03
**Success Criteria** (what must be TRUE):
  1. Next.js is upgraded to 14.2.35+ and the CVE-2025-29927 middleware bypass no longer works
  2. Hitting any AI endpoint (chat, quiz, guide) without a valid session returns 401
  3. Every API route rejects malformed input with a 400 error (Zod validation)
  4. Requests with mismatched or missing Origin header are rejected by middleware
**Plans:** 3 plans

Plans:
- [x] 01-01-PLAN.md -- CVE patch, middleware Origin validation, requireAuth helper, Zod schemas
- [x] 01-02-PLAN.md -- Auth + Zod on AI generation endpoints (chat, quiz/generate, guide/generate, exams)
- [x] 01-03-PLAN.md -- Auth + Zod on remaining routes (quiz/submit, quiz/grade, progress, chat/sessions)

### Phase 2: Usage Limits Infrastructure
**Goal**: The backend can track and enforce per-user daily usage caps on all AI features with no race conditions
**Depends on**: Phase 1
**Requirements**: USG-01, USG-02, USG-03, USG-04
**Success Criteria** (what must be TRUE):
  1. A `usage_limits` config table exists in Supabase with tunable daily caps editable without redeployment
  2. A `daily_usage` counter table tracks per-user feature usage and auto-resets daily
  3. The `check_and_increment_usage` RPC atomically checks and increments usage (concurrent calls never exceed the cap)
  4. All AI API routes call usage checking before processing and return 429 when the daily cap is reached
**Plans:** 2 plans

Plans:
- [x] 02-01-PLAN.md -- SQL migration (tables, RPC, RLS, seed data) and TypeScript usage helper
- [ ] 02-02-PLAN.md -- Route integration (wire checkUsage into chat, quiz, guide) and migration apply

### Phase 3: Usage UX & Rate Limiting
**Goal**: Students see how many daily credits they have left and get a clear Arabic page when limits are exceeded, while IP-based throttling protects auth and AI routes from brute-force abuse
**Depends on**: Phase 2
**Requirements**: USG-05, USG-06, API-04, AUTH-01
**Success Criteria** (what must be TRUE):
  1. The dashboard and AI feature pages show remaining daily credits for chat, quiz, and guide
  2. When a student exceeds their daily limit, they see a branded Arabic page explaining the limit and when it resets
  3. Rapid repeated requests from a single IP to auth or AI routes are throttled before reaching the application
  4. Password creation enforces strength rules consistent with Supabase auth settings
**Plans:** 2 plans

Plans:
- [ ] 03-01-PLAN.md -- Usage summary API, credits display component, limit-exceeded page, page wiring
- [ ] 03-02-PLAN.md -- IP-based rate limiting in middleware and password strength validation on signup

### Phase 4: Security Headers & Content Safety
**Goal**: The application sends proper security headers on every response and renders math content without innerHTML XSS vectors, with prompt injection defenses in place
**Depends on**: Phase 1
**Requirements**: SEC-P02, SEC-P03, SAFE-01, SAFE-02
**Success Criteria** (what must be TRUE):
  1. Every response includes HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, and Permissions-Policy headers
  2. A Content-Security-Policy-Report-Only header is present with unsafe-inline allowance for KaTeX, and reports are collectible
  3. MathMarkdown component uses katex.render DOM API instead of dangerouslySetInnerHTML
  4. System prompts include injection guardrails that prevent the AI from ignoring its role or leaking system instructions
**Plans:** 2 plans

Plans:
- [ ] 04-01-PLAN.md -- Security headers (HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy) and CSP report-only in next.config.js
- [ ] 04-02-PLAN.md -- MathMarkdown innerHTML XSS fix (katex.render DOM API) and prompt injection guardrails on all system prompts

### Phase 5: UX Polish & Launch Readiness
**Goal**: The remaining UX issues are resolved and standard web hygiene pages are in place for a professional public launch
**Depends on**: Phase 3, Phase 4
**Requirements**: UX-01, UX-02, UX-03, UX-04
**Success Criteria** (what must be TRUE):
  1. Mobile navbar remains visible when scrolling on iOS Safari and Android Chrome (h-dvh + safe-area)
  2. Navigating to a nonexistent route shows a branded Arabic/English 404 page
  3. robots.txt exists and disallows crawling of authenticated routes (dashboard, chat, quiz, etc.)
  4. A privacy policy page is accessible from the landing page footer
**Plans**: TBD
**UI hint**: yes

## Progress

**Execution Order:**
Phases execute in numeric order: 1 -> 2 -> 3 -> 4 -> 5
(Phase 4 can run in parallel with Phases 2-3 since it only depends on Phase 1)

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. CVE Patch & API Auth Lockdown | 0/3 | Planned | - |
| 2. Usage Limits Infrastructure | 0/2 | Planned | - |
| 3. Usage UX & Rate Limiting | 0/2 | Planned | - |
| 4. Security Headers & Content Safety | 0/2 | Planned | - |
| 5. UX Polish & Launch Readiness | 0/TBD | Not started | - |
