# Backend, database and credential follow-ups

1. Preserve existing local edits and collect live runtime errors, database advisors,
   query plans and migration history. Separate expected authorization failures and
   historical test errors from current production defects.
2. Reconcile repository migrations with the applied database schema and history,
   verifying that a future dry-run applies no historical schema twice.
3. Fix confirmed backend defects and measured database bottlenecks with targeted
   tests, preserving tenant isolation, quotas, payment authorization and records.
4. Inventory historical credential exposure without displaying secret values.
   Rotate or revoke the affected credentials through authorized service controls,
   updating deployments before old credentials are retired.
5. Validate migrations in a disposable database, run relevant tests and build,
   apply/release reviewed fixes, inspect production behavior and document residual
   issues precisely.

Additional user requirement: accept otherwise valid receipts paid up to 72 hours
before submission, and compare numeric transaction references against the nearest
trusted lower/higher references from the same receiving account's confirmed
statements in that window. Conflicts must immediately block automatic activation
and display an actionable review flag. Unverified receipts must never become
trusted chronology anchors; missing/unsupported references require review.
