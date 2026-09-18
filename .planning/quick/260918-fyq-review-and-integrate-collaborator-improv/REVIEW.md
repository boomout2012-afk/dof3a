# Collaborator integration review — 18 September 2026

## Scope

Fetched GitHub, fast-forwarded local main to `ac587e1`, and integrated the remaining
collaborator commit `f9d864f` on `review/collaborator-cleanup`. The earlier redesign,
administration and quiz-review pull requests were already merged. The remaining
commit improves server-rendered administration data and authentication/navigation.

## Confirmed issues corrected

- Administration and payment endpoints now use the same canonical membership
  authority. A stale legacy payment administrator row cannot retain revoked access.
  Database permissions explicitly remove inherited service-role writes to membership
  and audit tables; privileged operations retain checked, audited functions.
- User-editable display names are normalized before rendering, preventing arbitrary
  metadata objects from crashing administration pages.
- Authentication outages no longer bounce a locally valid session endlessly between
  login and destination resolution.
- Gemini and Ollama streams require successful completion. Interrupted, truncated
  or blocked responses are not persisted as completed answers. SSE parsing preserves
  multiline events and CR/LF boundaries.
- The mobile administration menu contains keyboard focus, makes the page inert,
  handles Escape/backdrop/close, restores focus, and closes on navigation or resize.
- Existing signup and automatic-RLS trigger functions no longer expose unnecessary
  public EXECUTE privileges. Their trigger behavior is unchanged.

## Repository cleanup

Removed tracked credentials, local tool state, an Office lock file and generated
artifacts from source control. Needed local files remain available; ambiguous files
were archived under ignored `.artifacts/repo-cleanup-20260918/`. Deployment ignores
also exclude local secrets and artifacts. No shared history was rewritten.

Preserved the owner's existing partnership-document edit and deleted knowledge
file. The `.gsd` junction was not removed. Historical credentials still require
rotation at their issuers; deleting current tracked copies does not revoke them.

## Validation

- Clean dependency installation; npm reported zero known vulnerabilities.
- 455 unit/route tests across 30 files passed; an independent final review reran
  156 targeted tests successfully and found no confirmed release blockers.
- ESLint, TypeScript and optimized Next.js build passed.
- Disposable PostgreSQL suite passed, including 99 payment assertions, concurrent
  usage/grading, administration permissions and trigger regressions.
- Production-mode HTTP checks: 23 anonymous protected APIs returned 401 and four
  public pages returned 200.
- 32 isolated browser checks passed, covering receipt upload/review, statement
  reconciliation, pagination, role navigation, responsive layout and keyboard
  behavior. No unexpected requests or browser errors.
- One bounded live Gemini request returned HTTP 200 with text and STOP completion.
  The full subject/provider matrix and a production load test were not repeated.
- Vercel production candidate `dpl_EqwRtPqfGJmUZyu3xY3qzqrsenfA` built successfully
  with production environment variables before database cutover.
- After migration and promotion, 21 live browser checks passed, including real
  owner login, server-rendered/reloaded settings, every admin section, mobile
  keyboard access, student preview, six student APIs and logout. No browser or
  server errors. An additional public probe verified four pages and eleven
  anonymous API denials.

## Release constraints

The connected database was missing migration 003. It retains all quiz rows and
usage counters, but the 37 unfinished legacy quizzes must be regenerated because
they lack server generation reservations. The 12 completed quizzes remain readable.
The administration schema already existed from a prior SQL Editor application;
its original CREATE TABLE migration must not be blindly replayed.

Payment activation is unchanged: price 49,999 SDG per 30 days, checkout disabled,
all receiving accounts disabled, receipt AI disabled. Historical secret rotation
and enabling leaked-password protection remain separate operational follow-up.
