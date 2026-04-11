# Phase 4: Security Headers & Content Safety - Context

**Gathered:** 2026-04-11
**Status:** Ready for planning
**Mode:** Auto-generated (infrastructure phase — discuss skipped)

<domain>
## Phase Boundary

Add HTTP security headers to every response, deploy CSP in report-only mode (with unsafe-inline for KaTeX compatibility), fix the MathMarkdown innerHTML XSS vulnerability by replacing with katex.render DOM API, and add prompt injection guardrails to AI system prompts.

</domain>

<decisions>
## Implementation Decisions

### Claude's Discretion
All implementation choices are at Claude's discretion — infrastructure/security phase.

Key research findings:
- Security headers go in next.config.js headers() function (CDN layer, covers all responses including static)
- CSP MUST be report-only mode (Content-Security-Policy-Report-Only) due to KaTeX inline styles
- CSP style-src must include 'unsafe-inline' for KaTeX
- CSP script-src needs 'unsafe-inline' for Next.js App Router
- CSP font-src needs fonts.gstatic.com for Google Fonts (Cairo, Tajawal)
- MathMarkdown.tsx uses span.innerHTML — replace with katex.render(text, span) DOM API
- Prompt injection guardrails: harden system prompts in src/lib/rag/prompts.ts and prompts-i18n.ts
- Do NOT add DOMPurify (react-markdown is already XSS-safe, DOMPurify would break KaTeX)

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `next.config.js` — minimal config, needs headers() added
- `src/components/chat/MathMarkdown.tsx` — has innerHTML XSS vector
- `src/lib/rag/prompts.ts` — system prompt templates
- `src/lib/rag/prompts-i18n.ts` — bilingual prompt templates

### Integration Points
- `next.config.js` — add async headers() with security header array
- `src/components/chat/MathMarkdown.tsx` — replace innerHTML with katex.render
- `src/lib/rag/prompts.ts` — add injection guardrails to system prompt
- `src/lib/rag/prompts-i18n.ts` — add injection guardrails to bilingual prompts

</code_context>

<specifics>
## Specific Ideas

No specific requirements — follow research recommendations.

</specifics>

<deferred>
## Deferred Ideas

- CSP enforcement mode (v2 — after report-only period confirms no breakage)

</deferred>
