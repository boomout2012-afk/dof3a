# Phase 5: UX Polish & Launch Readiness - Context

**Gathered:** 2026-04-11
**Status:** Ready for planning
**Mode:** Auto-generated (autonomous)

<domain>
## Phase Boundary

Fix mobile navbar disappearing on scroll (h-screen -> h-dvh + safe-area), create branded Arabic/English 404 page, add robots.txt disallowing authenticated routes, and create a privacy policy page accessible from the landing page footer.

</domain>

<decisions>
## Implementation Decisions

### Claude's Discretion
All implementation choices are at Claude's discretion — mix of CSS fix + simple pages.

Key research findings:
- Mobile nav: replace h-screen with h-dvh on authenticated layout container + add env(safe-area-inset-bottom) padding
- Tailwind 3.4+ supports h-dvh class natively
- 404: use Next.js not-found.tsx convention in app/ directory
- robots.txt: place in public/ directory, disallow /dashboard, /chat, /quiz, /guides, /exams, /progress
- Privacy policy: simple static page, Arabic primary, accessible from landing footer
- All UI should match existing dark theme (bg, bg-raised, sand-400 accent)

</decisions>

<code_context>
## Existing Code Insights

### Integration Points
- `src/app/(authenticated)/layout.tsx` — h-screen fix goes here
- `src/app/not-found.tsx` — Next.js 404 page
- `public/robots.txt` — static file served by Next.js
- `src/app/privacy/page.tsx` — new privacy policy page
- `src/app/page.tsx` or landing footer component — add privacy link

</code_context>

<specifics>
## Specific Ideas

No specific requirements beyond what's in the ROADMAP.

</specifics>

<deferred>
## Deferred Ideas

None.

</deferred>
