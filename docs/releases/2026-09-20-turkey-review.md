# Turkey's subscription and study improvements

Reviewed collaborator commits `f91d548` through `07d2232`, based on `bcebee0`.
They add public subscription pricing, dashboard promotions, fixed study tracks,
unlimited study requests for verified administrators, persistent exam review,
parallel written-answer grading, and wrapping for Arabic quotations.

The release review corrected three regressions:

- Background grading refreshes could erase an unsubmitted exam's draft answers.
  Refreshes now preserve drafts while accepted answers remain server-owned.
- Arabic variables and coordinate expressions could be mistaken for prose.
  Ambiguous expressions retain mathematical rendering and semantics.
- Switching from signup to login, or returning to completed onboarding, could
  lose the intended billing destination. Only the fixed `/billing` destination
  is preserved; arbitrary return URLs remain rejected.

## Database and configuration

All 21 repository migrations already match the hosted migration history.
The four collaborator migrations were applied before this application release;
they must not be reapplied to the existing production project.

The existing catalogue has a 49,999 SDG offer through September 25, 2026 at
23:44:37 Sudan time, followed by the 79,999 SDG standard price. Checkout remains
disabled. The review does not change prices, bank accounts, roles, student
allowances, or existing grades.

The security advisor has no new findings. Its existing leaked-password
protection warning remains. The production dependency audit found no known
vulnerabilities.

## Verification

The local PostgreSQL integration suite passed payment authorization, concurrent
usage reservations, membership revocation, saved review status, immutable
answers, lease recovery, offer expiry, price snapshots and fixed study tracks.
It used disposable loopback databases, with no production writes.

The built application passed 25 anonymous API access checks and four public
page checks. The homepage's current catalogue and Arabic pricing layout were
also verified in the browser. All 721 automated tests passed across 47 files;
lint and the production build passed. Independent reviewers approved the final
draft recovery, Arabic rendering and billing-continuation fixes.

## Rollback

The previous production deployment is `dpl_FcuCSAjzQy7SU1WHzBpcaYiRRYQM`
(`bcebee0`). It remains available for application rollback. The collaborator
migrations preserve the older RPC contracts and were already running with that
application version. Preserve saved submissions and migration history during
an application rollback.
