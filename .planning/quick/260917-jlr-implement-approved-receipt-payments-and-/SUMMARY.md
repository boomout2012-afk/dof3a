# Receipt payments implementation

Implemented on `feature/receipt-payments` for the approved 30-day premium plan.
Students can choose a configured bank, upload private receipt evidence, receive
access after deterministic acceptance, and follow payment history. Administration
supports account/plan setup, receipt correction and decisions, reviewed CSV/XLSX/
PDF statements, reconciliation, manual matching, revocation/restoration and audit.
Queues have server pagination, filtering and exact counts.

The three observed bank templates have conservative defaults. Neither image
appearance nor a plausible reference is treated as proof of received money.
Paired receiving-account statements and explicit administrator configuration are
required before automatic bank acceptance/matching is enabled. Flags never revoke
access automatically. Original evidence is immutable and private.

Paid allowances are enforced server-side. Quiz generation now reserves quota,
creates trusted question records, and checkpoints grading so retries do not cost
another quiz or permit modified answers. Free allowances remain available.

See `DATABASE.md` for transactional contracts, `REVIEW.md` for corrected findings,
`VERIFICATION.md` for evidence, and `docs/payments/README.md` for deployment and
daily operation. After the owner supplied the price and requested administrator
creation, additive migration 002 was applied to Supabase as `20260917130248`.
The monthly price was set to 49,999 SDG with checkout disabled, and the requested
administrator was created through Supabase Auth and assigned the payment-admin
role. Password sign-in was verified. Migration 003 remains pending coordinated
application promotion; existing study functionality has not been switched over.

Launch configuration still requires premium limit confirmation, actual owned
receiving accounts, a paid Gemini project and paired bank statements. Existing
unrelated dependency advisories are recorded in review. The Git-triggered Vercel
preview initially failed because its Preview environment lacked both public
Supabase variables. Branch-specific Preview variables are now configured, and
deployment `dpl_HTTdVmJGKH9DgTakirRYRykni2Ua` passed the live admin/login check.
The review is published as GitHub PR #1. Production application promotion and
migration 003 remain pending the coordinated release.

Preserved the user's existing partnership memo edit and deletion of
`.gsd/KNOWLEDGE.md`; neither belongs to this change.
