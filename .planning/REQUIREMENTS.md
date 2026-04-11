# Requirements: Dof3a Launch Hardening

**Defined:** 2026-04-11
**Core Value:** Students get accurate, curriculum-aligned answers — protected from API abuse and security vulnerabilities before public launch.

## v1 Requirements

Requirements for launch hardening. Each maps to roadmap phases.

### Security Patching

- [ ] **SEC-P01**: Upgrade Next.js to 14.2.35 patching CVE-2025-29927 middleware auth bypass
- [ ] **SEC-P02**: Add HTTP security headers (HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy)
- [ ] **SEC-P03**: Add CSP in report-only mode with unsafe-inline for KaTeX compatibility

### API Protection

- [ ] **API-01**: All AI endpoints (chat, quiz, guide) require authenticated user, return 401 for anonymous
- [ ] **API-02**: Zod input validation schemas on every API route
- [ ] **API-03**: Origin header validation in middleware for CSRF protection
- [ ] **API-04**: IP-based rate limiting on auth and AI routes via @vercel/firewall

### Usage Limits

- [ ] **USG-01**: Supabase `usage_limits` config table with tunable daily caps per feature
- [ ] **USG-02**: Supabase `daily_usage` counter table with date-based auto-reset
- [ ] **USG-03**: Atomic `check_and_increment_usage` RPC function (no race conditions)
- [ ] **USG-04**: Usage checking integrated into all AI API routes
- [ ] **USG-05**: Usage feedback UI showing remaining daily credits to students
- [ ] **USG-06**: Branded Arabic limit-exceeded page

### Auth Hardening

- [ ] **AUTH-01**: Password strength validation synced with Supabase settings

### Content Safety

- [ ] **SAFE-01**: Fix MathMarkdown innerHTML XSS — replace with katex.render DOM API
- [ ] **SAFE-02**: Prompt injection guardrails via system prompt hardening

### UX Fixes

- [ ] **UX-01**: Fix mobile navbar disappearing on scroll (h-screen -> h-dvh + safe-area)
- [ ] **UX-02**: Custom 404 page
- [ ] **UX-03**: robots.txt disallowing authenticated routes
- [ ] **UX-04**: Privacy policy page

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Monitoring

- **MON-01**: Usage analytics dashboard (admin view of daily usage across users)
- **MON-02**: Gemini API cost tracking and budget alerts

### Auth Enhancement

- **AUTH-02**: Email verification with gentle banner (not mandatory)
- **AUTH-03**: OAuth social login (Google)

### Security Hardening

- **SEC-H01**: CSP enforcement mode (after report-only period confirms no breakage)
- **SEC-H02**: Supabase connection pooler optimization

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Redis/Upstash for rate limiting | Unnecessary paid service — Supabase + @vercel/firewall sufficient at launch scale |
| CSRF token library | SEC-01 is a false positive — Supabase Auth uses SameSite=Lax cookies, Origin validation sufficient |
| DOMPurify | react-markdown is already XSS-safe, DOMPurify would break KaTeX math rendering |
| CAPTCHA on auth forms | Friction for students — rate limiting + email verification sufficient |
| Admin dashboard | Manage via Supabase dashboard directly |
| Complex password rules | Frustrates students on Arabic mobile keyboards |
| Mandatory email verification | Blocks Sudanese students with unreliable email providers |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| SEC-P01 | Phase 1 | Pending |
| API-01 | Phase 1 | Pending |
| API-02 | Phase 1 | Pending |
| API-03 | Phase 1 | Pending |
| USG-01 | Phase 2 | Pending |
| USG-02 | Phase 2 | Pending |
| USG-03 | Phase 2 | Pending |
| USG-04 | Phase 2 | Pending |
| USG-05 | Phase 3 | Pending |
| USG-06 | Phase 3 | Pending |
| API-04 | Phase 3 | Pending |
| AUTH-01 | Phase 3 | Pending |
| SEC-P02 | Phase 4 | Pending |
| SEC-P03 | Phase 4 | Pending |
| SAFE-01 | Phase 4 | Pending |
| SAFE-02 | Phase 4 | Pending |
| UX-01 | Phase 5 | Pending |
| UX-02 | Phase 5 | Pending |
| UX-03 | Phase 5 | Pending |
| UX-04 | Phase 5 | Pending |

**Coverage:**
- v1 requirements: 20 total
- Mapped to phases: 20
- Unmapped: 0

---
*Requirements defined: 2026-04-11*
*Last updated: 2026-04-11 after roadmap creation*
