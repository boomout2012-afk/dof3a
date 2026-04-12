# Domain Pitfalls

**Domain:** Security hardening, usage limits, and mobile UX for a Next.js 14 + Supabase AI education app
**Researched:** 2026-04-11

---

## Critical Pitfalls

Mistakes that cause rewrites, security breaches, or cost blowouts.

### Pitfall 1: CSP Breaks KaTeX Math Rendering

**What goes wrong:** Adding a strict Content-Security-Policy header (as recommended by audit finding SEC-07) blocks KaTeX inline styles, breaking all math rendering across chat, quizzes, and study guides. The app uses `rehype-katex` and a custom `MathMarkdown` component that relies on KaTeX's inline `style` attributes. A strict CSP with `style-src 'self'` silently kills every equation without visible errors -- students see broken or missing formulas.

**Why it happens:** The security audit recommends adding CSP headers to `next.config.js`, and standard CSP templates disallow inline styles. KaTeX generates HTML with inline `style` attributes (for positioning, sizing, spacing of math glyphs). This is a known, unresolved KaTeX architectural issue (KaTeX/KaTeX#4096). Developers copy-paste CSP configs from security guides without testing against their rendering pipeline.

**Consequences:** Every math-heavy subject (Physics, Chemistry, Mathematics) becomes unusable. Students see raw LaTeX source or blank spaces where equations should be. The `renderRemainingMath` fallback in `MathMarkdown.tsx` (which uses `span.innerHTML = html`) also violates strict CSP.

**Prevention:**
- The CSP `style-src` directive MUST include `'unsafe-inline'` as long as KaTeX is the math renderer. This is a deliberate security tradeoff documented in the codebase.
- Alternatively, use nonce-based CSP via Next.js middleware (generate nonce per request, pass to KaTeX). This is complex but possible with Next.js App Router's experimental CSP support.
- Test CSP changes by loading a Physics quiz page and verifying equations render. Automate this with a visual regression test.
- The `renderRemainingMath` function in `MathMarkdown.tsx` sets `.innerHTML` directly -- this will also be blocked by CSP. If nonce-based CSP is used, this fallback must be rewritten to use DOM APIs instead.

**Detection:** After adding security headers, open any chat response containing `\frac{}{}` or `\sqrt{}` notation. If equations appear as raw text, CSP is blocking KaTeX.

**Phase mapping:** Must be addressed in the same phase as SEC-07 (security headers). Do not ship headers without testing math rendering.

**Confidence:** HIGH -- verified from KaTeX issue tracker and codebase inspection of `MathMarkdown.tsx`.

---

### Pitfall 2: Usage Limit Race Condition Allows Cost Overruns

**What goes wrong:** Per-user daily usage limits implemented with a "check then increment" pattern in Supabase allow concurrent requests to bypass limits. User sends 5 chat requests simultaneously; all 5 pass the limit check before any increment lands, resulting in 5 Gemini API calls instead of the intended cap.

**Why it happens:** The project plans to store usage counters in a Supabase config/usage table (PROJECT.md: "Usage limits stored in Supabase table"). A naive implementation reads the current count, checks against the limit, then increments -- three separate operations with no atomicity guarantee. On Vercel's serverless architecture, concurrent requests from the same user hit separate function instances with no shared state.

**Consequences:** A determined user (or a script) can exhaust the entire Gemini API budget by firing many parallel requests. On a free-tier Supabase plan, this also burns through connection pool limits. The whole point of usage limits (API cost protection) is defeated.

**Prevention:**
- Use a single atomic Postgres function: `SELECT increment_and_check_limit(user_id, 'chat', daily_limit)` that does `UPDATE ... SET count = count + 1 WHERE count < limit RETURNING count`. If no row is returned, the limit was reached. This is a single atomic SQL operation.
- The RPC function should use `FOR UPDATE` row-level locking to prevent concurrent updates to the same user's counter.
- Include the increment INSIDE the same transaction that initiates the AI call, not before it. If the AI call fails, the counter should still be incremented (to prevent retry-abuse) or use a "pending" state that resolves.
- Never check the limit in application code (JavaScript) and then call the database separately.

**Detection:** Load-test the chat endpoint with 10 concurrent requests from the same user when the limit is set to 5. If more than 5 succeed, the implementation is vulnerable.

**Phase mapping:** Core to the usage limits implementation. Must be the first thing built and tested.

**Confidence:** HIGH -- this is a well-known distributed systems problem, and the codebase confirms no existing rate limiting exists (CONCERNS.md: "No Rate Limiting on API Endpoints").

---

### Pitfall 3: Unauthenticated AI Endpoints Burn Budget Without Limits

**What goes wrong:** The `/api/chat` and `/api/quiz/generate` routes currently serve AI responses to unauthenticated users. Adding per-user usage limits only gates authenticated users, while anonymous users have unlimited access to the Gemini API.

**Why it happens:** The current code explicitly allows this pattern. In `chat/route.ts` (line 27-28): auth failure does not return 401 -- it continues without persistence. In `quiz/generate/route.ts` (line 31): "unauthenticated users still get questions, just no DB persistence." The audit finding SEC-10 only mentions per-user limits, so developers may implement limits only for logged-in users and miss the anonymous path entirely.

**Consequences:** Anyone can call `/api/chat` or `/api/quiz/generate` without logging in, consuming Gemini API credits with zero tracking or limits. A single curl command in a loop can drain the API budget. This is the highest financial risk for a free launch.

**Prevention:**
- Require authentication for ALL AI-consuming endpoints: `/api/chat`, `/api/quiz/generate`, `/api/guide/generate`, `/api/quiz/grade`, `/api/quiz/submit`. Return 401 if `user` is null.
- Add IP-based rate limiting as a secondary defense in middleware for the case where stolen session cookies are used across many IPs. Vercel's edge middleware can check `x-forwarded-for` with a simple in-memory counter (imperfect but adds friction).
- The middleware already protects page routes (line 33-34 in `middleware.ts`) but NOT `/api/*` routes. Add `/api/chat`, `/api/quiz`, `/api/guide` to the `protectedPaths` array, or better: add auth checks in each API route handler (which most already do, but don't enforce).

**Detection:** Run `curl -X POST https://dof3a.vercel.app/api/chat -H "Content-Type: application/json" -d '{"message":"test"}'` without auth cookies. If you get a streaming response instead of 401, anonymous access is open.

**Phase mapping:** Must be addressed BEFORE usage limits are implemented. Limits without auth enforcement are meaningless.

**Confidence:** HIGH -- directly verified from codebase. The chat route, quiz generation, and guide generation all proceed without authentication.

---

### Pitfall 4: innerHTML in MathMarkdown Creates Stored XSS Vector

**What goes wrong:** The `MathMarkdown.tsx` component's `renderRemainingMath` function sets `span.innerHTML = html` (line 73) with content derived from AI responses. If a prompt injection attack causes the AI to include malicious HTML in a LaTeX-like format, it bypasses React's XSS protections and executes in the student's browser.

**Why it happens:** The MathMarkdown component has a fallback path that scans DOM text nodes for unrendered LaTeX and re-renders them with KaTeX. The KaTeX output is inserted via `.innerHTML`. While KaTeX itself sanitizes input, the regex-based detection (`LATEX_RE` on line 21) may match text that is not actually LaTeX, passing it through KaTeX with `throwOnError: false`, which can produce HTML containing parts of the original input text.

**Consequences:** A crafted prompt injection that causes the AI to output something like `\text{<img src=x onerror=alert(1)>}` could potentially execute JavaScript in the student's browser context, accessing their Supabase session cookie and exfiltrating their data.

**Prevention:**
- Replace `span.innerHTML = html` with a safer alternative. KaTeX's `renderToString` should produce safe output, but the insertion method bypasses React's reconciliation. Use `katex.render(text, span)` instead of `renderToString` + `innerHTML`, as `render()` uses DOM APIs directly.
- Add DOMPurify as a safety net: `span.innerHTML = DOMPurify.sanitize(html, { ADD_TAGS: ['annotation', 'semantics'], ADD_ATTR: ['encoding'] })` to allow KaTeX's MathML output while stripping script tags.
- The `react-markdown` component itself is safe (it uses React elements, not innerHTML). The vulnerability is specifically in the `renderRemainingMath` fallback.

**Detection:** Send a chat message containing `\text{<script>alert(1)</script>}` and inspect whether the script tag appears in the DOM.

**Phase mapping:** Should be fixed in the security hardening phase alongside SEC-08 (XSS protection).

**Confidence:** MEDIUM -- the attack path exists in code, but KaTeX may sanitize the specific payloads. Needs testing to confirm exploitability.

---

## Moderate Pitfalls

### Pitfall 5: CSRF Audit Finding Is Largely a False Positive for Supabase Auth

**What goes wrong:** The team spends significant effort implementing CSRF token infrastructure (as SEC-01 recommends) when Supabase's cookie-based auth with SameSite attributes already provides CSRF protection for the authentication flow.

**Why it happens:** The black-box audit (scored 5.5/10) could not inspect the actual cookie attributes set by `@supabase/ssr`. The audit report recommends adding a `csrf` npm package and manual token verification. But Supabase SSR sets `SameSite=Lax` on auth cookies by default, which prevents cross-site POST requests from carrying session cookies -- which is the primary CSRF attack vector.

**Consequences:** Wasted development time implementing a CSRF library that adds complexity without meaningful security improvement. Risk of breaking the auth flow if CSRF tokens are implemented incorrectly (e.g., token not passed through Supabase's cookie refresh cycle).

**Prevention:**
- Verify that Supabase auth cookies have `SameSite=Lax` or `SameSite=Strict` set. Inspect cookies in browser DevTools after login.
- For the non-auth API routes (`/api/chat`, `/api/quiz/*`), CSRF is already mitigated because: (1) they require `Content-Type: application/json` which browsers don't send from cross-origin forms, and (2) Supabase session validation happens per-request via `supabase.auth.getUser()`.
- Document this as a verified false positive in the audit response. The audit finding SEC-01 can be closed with evidence rather than code changes.
- If additional CSRF protection is desired, use the `Origin` header check in middleware (compare `request.headers.get('origin')` against allowed origins). This is lightweight and effective.

**Detection:** Check the `Set-Cookie` response header after login. If it contains `SameSite=Lax` or `SameSite=Strict`, CSRF on auth is already mitigated.

**Phase mapping:** Should be investigated first in the security phase to avoid unnecessary work. Triage audit findings before implementing fixes.

**Confidence:** MEDIUM -- Supabase SSR documentation confirms SameSite defaults, but the exact cookie configuration should be verified in the deployed environment.

---

### Pitfall 6: Streaming Response Persistence Fails on Client Disconnect

**What goes wrong:** The chat API accumulates the full AI response in memory (`fullResponseText`) and persists to Supabase only after the stream completes (lines 101-157 in `chat/route.ts`). If the student closes the browser tab, navigates away, or loses network during streaming, the persistence block may not execute, and the message is lost or partially saved.

**Why it happens:** On Vercel serverless, the function lifecycle is tied to the response. The code correctly persists BEFORE calling `controller.close()` (as noted in the comment on line 101-103), but if the client disconnects, Vercel may terminate the function before the persistence block runs. The `ReadableStream.cancel()` method is not reliably called by Vercel's runtime on client disconnect.

**Consequences:** Students lose AI responses they received. Chat history has gaps. The `persist` SSE event is never sent, so the client doesn't know the save failed. With usage limits in place, the student has used a "credit" but has no saved response.

**Prevention:**
- This is already partially mitigated in the current code (persist before close). The remaining risk is Vercel killing the function before the persist block completes.
- For critical reliability: decouple persistence from streaming. After the stream starts, fire a separate fetch to a `/api/chat/persist` endpoint that saves the message. This endpoint runs in its own function lifecycle.
- Simpler approach: use Vercel's `waitUntil()` API (available in Next.js 14.1+) to continue execution after the response is sent. `(globalThis as any).__NEXT_AFTER = true` and `import { after } from 'next/server'` to schedule the persist after stream completes.
- Do NOT decrement the usage counter if persistence fails -- this prevents a retry-abuse vector where users intentionally disconnect to get free queries.

**Detection:** Start a chat, then quickly close the browser tab while the response is still streaming. Check the database -- if the assistant message is missing but the user message exists, persistence failed.

**Phase mapping:** Should be improved during security hardening, as it interacts with usage limit accounting.

**Confidence:** MEDIUM -- the current code already addresses the most common case. The edge case of Vercel killing the function early is hard to reproduce reliably.

---

### Pitfall 7: Supabase Free Tier Connection Pool Exhaustion Under Usage Limits

**What goes wrong:** Implementing usage limits with a Supabase table adds a database query to every AI API request (check limit, increment counter). Combined with the existing queries (auth check, subject resolution, RAG retrieval, message persistence), each chat request makes 5-7 Supabase queries. The Supabase free tier allows a limited connection pool, and under moderate load (20+ concurrent students), connections are exhausted.

**Why it happens:** Each Vercel serverless function instance opens its own Supabase connection. The service role client in `retriever.ts` and `subjects.ts` creates a new client per request (no connection pooling). The free Supabase tier provides a direct connection limit that gets saturated quickly. The usage limit check adds yet another query per request.

**Consequences:** Students see "Failed to generate response" errors. Database timeouts cascade -- auth checks fail, which makes the app appear logged-out. The app becomes unusable during peak study hours (evening before exams).

**Prevention:**
- Use Supabase's connection pooler (Supavisor) URL instead of the direct connection URL. This is a config change, not a code change. The pooler URL is available on all tiers including free.
- Combine the usage limit check with the auth check into a single RPC call: `SELECT check_user_and_limit(user_id, 'chat')` that returns both the user profile and whether they're within limits.
- Cache the subject resolution result (already partially done in `subjects.ts` with module-level cache) but ensure the cache persists across serverless invocations (it won't -- each cold start resets it). Consider pre-loading subjects at build time or using Vercel KV for a shared cache.
- The `createRAGClient()` in `retriever.ts` creates a new Supabase client per call. Extract this to a module-level singleton.

**Detection:** Monitor Supabase dashboard connection count during a simulated load test with 20 concurrent users. If connections exceed the pool limit, requests will queue and eventually timeout.

**Phase mapping:** Must be considered when designing the usage limits table and query pattern.

**Confidence:** HIGH -- Supabase free tier connection limits are well-documented, and the codebase creates multiple Supabase clients per request as confirmed in CONCERNS.md ("Supabase Client Creation Duplication").

---

### Pitfall 8: Password Policy Enforcement Diverges Between Client and Supabase

**What goes wrong:** The audit finding SEC-04 recommends adding password strength validation. Developers add client-side validation (Zod schema with min length, uppercase, number, special char) but forget that Supabase Auth has its own minimum password length setting (default: 6 characters). A mismatch means: (1) the API still accepts weak passwords via direct calls, or (2) Supabase rejects passwords that the client considers valid.

**Why it happens:** The signup form currently has `minLength={6}` on the password input (signup/page.tsx line 53). Supabase Auth's password policy is configured in the Supabase dashboard (Authentication > Policies), not in code. Developers add Zod validation in the form component but don't update the Supabase dashboard setting to match, creating two sources of truth.

**Consequences:** Users who call the Supabase auth API directly (bypassing the form) can still create accounts with weak passwords. Or worse: the client enforces "8 chars + uppercase + number + symbol" but Supabase's dashboard still accepts 6-character passwords, so the validation is cosmetic only.

**Prevention:**
- Configure password minimum length in Supabase Dashboard > Authentication > Policies to match the client-side requirement.
- Add server-side validation in the signup flow BEFORE calling `supabase.auth.signUp()`. Even though the form validates, the API route should also validate.
- Keep both validations in a shared schema (e.g., `src/lib/validation.ts`) so they stay synchronized.
- Test by calling `supabase.auth.signUp({ email, password: 'weak' })` directly -- if it succeeds, server-side validation is missing.

**Detection:** Attempt to sign up via the Supabase JS client directly (browser console) with a password that passes Supabase's default policy but fails the intended policy (e.g., "123456"). If the account is created, the policy is not enforced server-side.

**Phase mapping:** Part of the auth security hardening phase.

**Confidence:** HIGH -- the current signup form only has `minLength={6}` with no complexity requirements, confirmed from `signup/page.tsx`.

---

### Pitfall 9: Email Verification Blocks Student Onboarding in Sudan

**What goes wrong:** Implementing email verification (audit finding SEC-05) causes students to never complete signup because email delivery to common Sudanese email providers is unreliable, and many students use shared or temporary emails.

**Why it happens:** Supabase Auth supports email verification, but the default SMTP (Supabase's built-in mailer) has low deliverability to non-major providers. Sudanese students may use local ISP email, university email with aggressive spam filters, or shared family email accounts. Requiring email verification for an educational tool targeting Year 12 students (ages 16-18) creates excessive friction.

**Consequences:** Students cannot access the app. Signup funnel drops dramatically. The team gets support requests in Arabic about "verification email not received." The security improvement causes more harm than the vulnerability it prevents.

**Prevention:**
- Do NOT enable mandatory email verification at launch. Instead, implement it as optional/delayed: allow access immediately, send verification email in background, and add a gentle banner ("Verify your email to save your progress").
- Rate-limit signup by IP address (max 3 accounts per IP per hour) to prevent mass account creation without relying on email verification.
- If email verification is required, use a code-based flow (6-digit code displayed on screen after signup) rather than a link-based flow, as students may check email on a different device.
- Consider adding phone number verification as an alternative -- more reliable in Sudan than email.

**Detection:** Test signup flow with a non-Gmail/Outlook email address. Check Supabase dashboard for email delivery logs. If delivery rate is below 80%, verification will block users.

**Phase mapping:** Should be deliberately deferred or made optional in the auth security phase. Do not implement SEC-05 literally.

**Confidence:** MEDIUM -- based on general knowledge of email deliverability in developing markets. Specific Sudanese email provider reliability is not verified.

---

### Pitfall 10: Mobile Bottom Nav Overlaps Content on iOS Safari

**What goes wrong:** The authenticated layout uses `h-screen` (CSS `height: 100vh`) for the main container (layout.tsx line 103). On iOS Safari, `100vh` includes the area behind the browser's address bar and bottom toolbar, causing the app's bottom navigation to be partially hidden behind Safari's native UI.

**Why it happens:** iOS Safari's `100vh` is intentionally larger than the visible viewport -- it equals the viewport height when the address bar is minimized. When the address bar is visible (which it is on initial page load and after scroll-to-top), the bottom nav is pushed below the visible area. The app's bottom nav (`nav className="md:hidden shrink-0..."` on line 279) renders at the very bottom of the `h-screen` container, which on iOS extends behind Safari's bottom bar.

**Consequences:** Students on iPhones (the most common smartphone in many markets) cannot reliably tap the bottom navigation items. The "chat" and "quiz" buttons may be partially or fully obscured. This is the mobile UX issue mentioned in PROJECT.md: "Fix mobile navbar disappearing on scroll."

**Prevention:**
- Replace `h-screen` with `h-dvh` (dynamic viewport height) in the authenticated layout. Tailwind CSS 3.4+ supports `h-dvh` natively. `dvh` adjusts as Safari's toolbar appears/disappears.
- Add `env(safe-area-inset-bottom)` padding to the bottom nav to account for devices with home indicators (iPhone X+): `pb-[env(safe-area-inset-bottom)]`.
- Add the viewport meta tag to include `viewport-fit=cover` in the root layout: `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`.
- Test on actual iOS devices or Safari's responsive design mode (which simulates the address bar behavior).
- Fallback for older browsers: `height: 100vh; height: 100dvh;` (CSS cascade -- browsers that don't support dvh use vh).

**Detection:** Open the app on iOS Safari (or Chrome on iOS, which uses Safari's engine). If the bottom nav icons are cut off or require scrolling to reach, the viewport calculation is wrong.

**Phase mapping:** Part of the mobile UX fixes phase. Quick fix with high impact.

**Confidence:** HIGH -- confirmed from codebase inspection: `h-screen` on line 103 of the authenticated layout, and the bottom nav is a child of this container. This is a well-documented iOS Safari behavior.

---

## Minor Pitfalls

### Pitfall 11: Usage Limit Config Table Missing Reset Mechanism

**What goes wrong:** Daily usage counters accumulate but never reset. If the counter reset relies on application code (a cron job or edge function), and that job fails or is forgotten, all users hit their limit permanently after day one.

**Prevention:**
- Use a Postgres function that checks `date_trunc('day', last_reset_at)` against the current date. If it's a new day, reset the counter atomically within the same check-and-increment function.
- Do NOT rely on an external cron job to reset counters. The reset must be implicit in the check.
- Store the raw timestamp of each usage event rather than a counter. Count events `WHERE created_at > date_trunc('day', now())` for the current day's usage. This is slightly slower but eliminates the reset problem entirely.

**Phase mapping:** Core to usage limits design.

---

### Pitfall 12: Security Headers Break Supabase Auth Redirect

**What goes wrong:** Adding `X-Frame-Options: DENY` (SEC-07 recommendation) breaks Supabase's email confirmation callback if it opens in an iframe context. Adding a restrictive `Content-Security-Policy` `connect-src` breaks the Supabase JS client's connection to the Supabase API.

**Prevention:**
- The CSP `connect-src` directive must include the Supabase project URL: `connect-src 'self' https://*.supabase.co`.
- The CSP `script-src` must allow Next.js inline scripts if not using nonce-based CSP.
- Test all auth flows (signup, login, callback, password reset) after adding security headers.
- Add headers incrementally: start with `X-Content-Type-Options: nosniff` and `Referrer-Policy` (safe, no breakage risk), then add CSP in report-only mode first (`Content-Security-Policy-Report-Only`), and only enforce after monitoring for violations.

**Phase mapping:** Part of security headers implementation. Use CSP report-only mode first.

---

### Pitfall 13: Prompt Injection via RAG-Retrieved Content (Indirect Injection)

**What goes wrong:** The system prompt defenses against direct prompt injection (SEC-09) are implemented, but the RAG pipeline retrieves chunks from ingested documents that may contain adversarial content. If a malicious document is ingested (or an existing document contains text that looks like instructions), the AI follows those instructions instead of the system prompt.

**Prevention:**
- Separate retrieved context from the system prompt with clear delimiters: `<context>...</context>` tags that the system prompt explicitly instructs the model to treat as untrusted data.
- Validate RAG chunk content before insertion into the prompt -- reject chunks containing instruction-like patterns ("ignore", "system prompt", "you are now").
- This is a lower risk for Dof3a specifically because the ingested documents are curated textbooks, not user-uploaded content. But document the assumption that only trusted content is ingested.

**Phase mapping:** Should be considered during prompt injection hardening (SEC-09).

---

### Pitfall 14: Service Role Key Used for Read-Only RAG but Grants Full Write Access

**What goes wrong:** The `SUPABASE_SERVICE_ROLE_KEY` used in `retriever.ts` and `subjects.ts` bypasses ALL Row Level Security policies. While the code only reads from these clients, if a code change accidentally uses the service client for a write operation (e.g., logging, caching), it bypasses RLS and could write data without user context.

**Prevention:**
- Create a dedicated Postgres role with read-only access to the `chunks`, `documents`, and `subjects` tables. Use this role's credentials instead of the service role key for RAG operations.
- If creating a custom role is too complex for the free tier, add a code-level safeguard: wrap the service client in a proxy that throws on `.insert()`, `.update()`, `.delete()`, and `.upsert()` calls.
- Add a comment and lint rule: the service client must only be used in `retriever.ts` and `subjects.ts`. Any new usage should be reviewed.

**Phase mapping:** Part of security hardening, can be addressed alongside RLS review.

---

## Phase-Specific Warnings

| Phase Topic | Likely Pitfall | Mitigation |
|---|---|---|
| Security headers (SEC-07) | CSP breaks KaTeX math rendering (Pitfall 1) and Supabase auth (Pitfall 12) | Use `style-src 'unsafe-inline'` for KaTeX; include Supabase URL in `connect-src`; deploy CSP in report-only mode first |
| Usage limits | Race condition on concurrent requests (Pitfall 2); connection pool exhaustion (Pitfall 7); no counter reset (Pitfall 11) | Use atomic Postgres function for check-and-increment; use Supabase connection pooler; embed reset logic in the check function |
| Auth hardening (SEC-01 thru SEC-05) | CSRF is false positive (Pitfall 5); password policy mismatch (Pitfall 8); email verification blocks students (Pitfall 9) | Verify Supabase SameSite cookies before implementing CSRF; sync client and Supabase dashboard password policy; defer or make email verification optional |
| AI endpoint protection (SEC-10) | Anonymous users bypass limits (Pitfall 3) | Require authentication on ALL AI endpoints before implementing per-user limits |
| XSS protection (SEC-08) | innerHTML in MathMarkdown (Pitfall 4) | Replace innerHTML with KaTeX DOM render API; add DOMPurify as safety net |
| Mobile UX fix | Bottom nav hidden on iOS Safari (Pitfall 10) | Replace `h-screen` with `h-dvh`; add safe-area padding; add `viewport-fit=cover` |
| Streaming reliability | Persistence fails on disconnect (Pitfall 6) | Use `waitUntil()` or decouple persistence; do not refund usage credits on persistence failure |

---

## Sources

- [KaTeX CSP Issue #4096](https://github.com/KaTeX/KaTeX/issues/4096) -- KaTeX inline styles incompatible with strict CSP
- [Next.js CSP Guide](https://nextjs.org/docs/app/guides/content-security-policy) -- Official nonce-based CSP documentation
- [OWASP LLM01:2025 Prompt Injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/) -- Prompt injection ranked #1 LLM vulnerability
- [Supabase RLS Documentation](https://supabase.com/docs/guides/database/postgres/row-level-security) -- Service role bypass behavior
- [Supabase Rate Limiting Discussion](https://github.com/orgs/supabase/discussions/36512) -- Database-based rate limiting patterns
- [Vercel SSE Streaming](https://vercel.com/blog/streaming-for-serverless-node-js-and-edge-runtimes-with-vercel-functions) -- Serverless streaming constraints
- [iOS Safari 100vh Issue](https://dev-tips.com/css/overlapping-bottom-navigation-bar-despite-100vh-in-ios-safari) -- dvh viewport units fix
- Codebase inspection: `src/components/MathMarkdown.tsx`, `src/app/api/chat/route.ts`, `src/app/api/quiz/generate/route.ts`, `src/app/(authenticated)/layout.tsx`, `src/middleware.ts`, `src/lib/rag/retriever.ts`
- External security audit: `dof3a-security-audit.html` (14 findings, 2 critical, 4 high, 5 medium, 3 low)
