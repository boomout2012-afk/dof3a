# Persistent exam review and faster grading

History previously selected only completed exams. Submitting an exam saved
answers but left its status pending until the last score was ready. Navigating
away aborted the page's retry loop, and grading processed written questions
serially with separate database checkpoints. Status reads and retry requests
also competed with new AI generations in the same 20-request rate bucket.

Submission now atomically saves answers and marks the exam `grading`. The new
client requests an immediate acknowledgement, then Next.js
[`after`](https://nextjs.org/docs/app/api-reference/functions/after) continues the
accepted work independently of the browser request's cancellation signal.
Written answers run with a maximum concurrency of four. MCQs and blank answers
are scored without calling AI. Each successful answer keeps its checkpoint, and
all in-flight work settles before the lease is released. Malformed AI output
remains ungraded rather than becoming a zero score.

The authenticated layout monitors saved reviews across study-page navigation.
It resumes interrupted reviews using server-owned answers, without generating a
new exam or consuming another quiz allowance. History shows unfinished exams,
`قيد التصحيح`, completed scores, and exhausted-review errors. Saved review pages
display progress, lock submitted answers and open the final result automatically.
New generation rate limits remain unchanged; status reads and review retries
have separate bounded buckets.

The worker retains the existing 60-second route limit, stops starting new work
after 35 seconds, and aborts provider calls at 45 seconds. This is a resumable
database-backed review, not an unlimited background process. If all app tabs are
closed and work exceeds the server deadline, the remaining work resumes when
the student returns. Three failed grading attempts leave an explicit
`review_required` state with the answers preserved. Actual speed still depends
on AI provider latency and throttling.

Migration `20260919134052_persist_quiz_review_status.sql` is applied to the hosted
Supabase project. It preserves RPC signatures, service-only grading permissions,
ownership checks, immutable answers and lease guards. Previously submitted
pending exams are backfilled to review status; completed scores are unchanged.
Hosted verification found one saved submission in `grading` and no submitted
exams left incorrectly marked `pending`.

Validation:

- 676 automated tests passed, including 5- and 15-question parallel grading,
  immediate acknowledgement, client cancellation, saved-answer resumption,
  checkpoint reuse, invalid output, deadlines and rate-bucket separation.
- The disposable PostgreSQL suite passed status transitions, null-answer resume
  denial before submission, saved-score recovery, duplicate/stale leases,
  immutable answers, terminal review, ownership and unchanged usage checks,
  alongside existing payment and concurrency regressions.
- `node scripts/test-quiz-review-ui.mjs` passed against a production Next build
  with synthetic local services: submit 15 answers, navigate to dashboard,
  find the review in history, reload, reopen locked answers, recover one failed
  AI response, and reach results automatically. Only that failed answer was
  retried, peak provider concurrency was four, and no quota RPC was called.
- Desktop review history and mobile completed history were visually inspected;
  mobile width was checked for overflow. Screenshots and logs are generated in
  `.artifacts/quiz-review/` and are not committed.
- Lint, TypeScript and the production build passed. Supabase reported only the
  existing [leaked-password protection warning](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).

Local development remains available on port 3107. The interface and worker code
need the GitHub pull request merged and deployed to become active on Vercel.
