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
daily operation. Supabase production was inspected read-only during development;
no live migration, account configuration or administrator grant was applied.

Launch configuration still requires the intended administrator identity, price,
premium limits, actual owned receiving accounts, a paid Gemini project and paired
bank statements. Existing unrelated dependency advisories are recorded in review.

Preserved the user's existing partnership memo edit and deletion of
`.gsd/KNOWLEDGE.md`; neither belongs to this change.
