# Receipt payments implementation

Started through the installed GSD compatibility CLI (`init quick`) on 2026-09-17. The user approved implementation of the conversation plan.

## Decisions

- Thirty-day premium with a free tier; SDG price and paid limits configured before checkout opens.
- Full access after receipt acceptance; statement discrepancies never automatically revoke it.
- Paid Gemini reads images. Deterministic rules decide acceptance. Private evidence storage.
- BOK, O-Cash and Fawri enabled independently; automatic acceptance/matching disabled until paired receipt/statement evidence validates an adapter.
- Supplied receipt images are sensitive local reference material, not repository fixtures or receiving-account configuration.

## Work packages

1. Payment schema, transactional grants, immutable audit events, privileged operations and database tests.
2. Receipt extraction/validation, upload and processing routes, reconciliation and admin operations.
3. Student billing and administrator screens with Arabic-first responsive layouts.
4. Reproducible usage schema, fail-closed limits and once-per-quiz grading.
5. Integration, authorization/concurrency tests, build/lint/browser verification, deployment instructions.

## Acceptance

Repeated receipts and parallel requests cannot grant access twice. Users cannot edit their role, payment approval or entitlements. Flagging never revokes. Imports are reviewable and idempotent; a bank credit settles one purchase only. Unclear receipts and unavailable extraction remain reviewable. No bank is automatically enabled from receipt samples alone.

## Verification

Run focused Vitest tests for each increment, PostgreSQL migration/authorization/concurrency checks against a disposable local database, then complete unit tests, typecheck, lint, build and browser smoke tests. Keep deployment and real bank confirmation distinct from local verification.
