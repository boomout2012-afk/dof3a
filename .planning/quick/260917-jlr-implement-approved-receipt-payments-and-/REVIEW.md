# Receipt payment review

Review covered request schemas, API ownership/admin checks, private storage,
database transactions and RLS, reconciliation, subscription usage, grading,
student/admin UI, import parsers and dependencies. Independent reviewers examined
the working changes; implementation agents fixed findings and reran targeted checks.

## Resolved findings

| Finding | Resolution and evidence |
| --- | --- |
| Raw settings rows failed strict schemas; seeded adapters lacked defaults | Explicit writable DTOs and complete adapter defaults; settings smoke/typecheck |
| Database transaction and audit fields differed from UI DTOs | Explicit status and audit mappings |
| Unmatch sent forbidden fields and disappeared on flagged matches | Separate payloads; show action from actual match |
| Empty daily statements could not be confirmed | Zero-row confirmation allowed; DB coverage tests |
| Manual approval failed when AI extraction was unavailable | Persist verified immutable hash before extraction; route and DB outage tests |
| Confirm action did not reconcile | Confirmation followed by reconciliation; existing manual retry remains available |
| Old bank references could confirm fresh receipt dates | Automatic date tolerance enforced and mismatch flagged; DB regression |
| Excel leading-zero formats lost identifier digits | Preserve simple all-zero formats; real workbook regression |
| ZIP size declarations were trusted before inflation | Count bounded actual native inflation, verify sizes and directory layout before ExcelJS; compressed input regressions |
| Reuploads overwrote existing statement paths / preview state differed | Persist preview state and resume uploaded files; three resume regressions |
| Requested replacements could not be uploaded after checkout expired | New replacement upload deadline, original transfer window preserved; DB regressions |
| Daily 24-hour statements never established a 48-hour posting window | Union complete coverage intervals; gaps remain awaiting; adjacent/overlap tests |
| Wrong-recipient outgoing debits invalidated incoming coverage | Retain debit as reviewed statement evidence without treating it as incoming credit; DB regression |
| Recorded receipt hash could be changed at finalization | Enforce immutable hash at record and finish; DB regressions |
| Receipt rejection still offered an impossible upload | Exclude rejected orders from upload eligibility |
| Failed manual acceptance closed the dialog | Check returned order status and surface review flags |
| Internal errors displaced public Arabic messages | Prefer public message in client error handler |
| Unknown statement direction defaulted to credit in the editor | Explicit unknown state; require correction before confirmation |
| Admin lists could silently omit older unresolved payments | Server paging/filtering and authoritative counts; associated evidence scoped to displayed rows |

## Dependency audit

ExcelJS introduced UUID 8.3.2's advisory. A scoped override to UUID 11.1.1
removed both new audit entries while retaining CommonJS support. Workbook tests
cover the resulting installed dependency combination.

`npm audit` still reports 21 entries: 2 critical, 13 high, 4 moderate and 2 low.
Every remaining package/version already existed in the baseline lockfile.
Next 14.2.35 and tar 6.2.1 are among the existing critical findings. Upgrading the
application framework and legacy dependency tree remains separate work before a
public payment launch; no claim is made that the whole application is security-clean.

Primary UUID advisory:
https://github.com/uuidjs/uuid/security/advisories/GHSA-w5hq-g745-h8pq

## Practical limits

No bank account ownership, real receipt authenticity, paired statement reference
mapping or paid Gemini configuration was inferred from the provided photos.
Banks are seeded disabled. Browser tests use mocked payment/auth infrastructure;
database tests run real PostgreSQL with Supabase-compatible role/storage stubs.
After additive production setup, a synthetic signed Storage upload/read check
passed and public access was denied; the test object was removed. Bank-specific
evidence and a complete staged checkout still need validation before enabling
customer payments.
