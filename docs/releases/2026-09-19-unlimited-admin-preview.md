# Unlimited admin student preview

Admin student preview previously hid the allowance display, but chat, exam and
summary requests still consumed the normal daily quota. Current `owner` and
`payments` memberships now bypass counting in the guarded database usage
functions. Ordinary student subscription limits are unchanged.

The allowance display now reads the server's answer and shows
`معاينة الطالب · استخدام غير محدود` for authorized admins. Unlimited use applies
to the admin's own study requests; adding a preview parameter or role to editable
metadata cannot grant it. Removing membership removes the exemption immediately.
Legacy payment-admin rows do not grant the exemption.

Quiz reservations remain mandatory and still authorize persistence and grading.
The existing RPC signatures are preserved: `2147483647` identifies unlimited
allowance for compatibility with deployed clients. It is not a counter or a cap;
admins return before quota comparisons and daily-usage writes.

Migration `20260919125600_unlimited_admin_student_preview.sql` was applied to the
hosted Supabase project on September 19. A rollback-only verification confirmed
the owner receives unlimited chat, quiz and guide allowances without changing
their usage records. No account roles, student limits or payment settings changed.

Validation: 664 automated tests passed, lint and type checking passed, and the
production build passed. The disposable PostgreSQL suite exercised both roles,
all three features, previously exhausted allowances, unchanged admin counters,
quiz grading, forged metadata, cross-user denial, membership revocation, and the
existing payment, usage concurrency and private-function security regressions.
The security advisor returned only the existing
[leaked-password protection warning](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).

The GitHub fetch found `origin/main` at `bcebee0`, already included in this branch.
The preceding subscription cards, timed offer, study-track restrictions and
student sidebar removal remain included. GitHub changes need merging into the
production branch for the new interface to deploy; the database exemption is
already compatible with the currently deployed application.
