# Receipt layout observations

These observations come from the seven local sample images supplied on
2026-09-17. They are template hints, not a bank specification or proof that any
pictured recipient belongs to Dof3a. Images and personal banking details are not
stored in this repository.

| Adapter | Observed layout | Required validation before automatic use |
| --- | --- | --- |
| `bankak-ar-v1` / BOK | Arabic green Bankak layout; 11-digit operation number; 16-digit accounts often grouped or wrapped; large check icon | Confirm icon semantics, full receiving identity, reference shared with statement, currency policy and supported date formats |
| `ocash-en-v1` / O-Cash | English white layout; 19-digit reference and 21-digit accounts including leading zeros; explicit successful-transaction text; 12/24-hour times | Preserve identifiers as text; verify date order and statement reference mapping; handle absent currency conservatively |
| `fawri-ar-v1` / Fawri | Arabic purple layout; 12-digit reference beginning with zero; one short destination identifier and a longer wrapped source account; explicit success text | Confirm what the short recipient identifier represents, aliases, currency and day/month ordering using the actual receiving account's statement |

One Bankak crop omits reference, date and success evidence and must remain in
review. Copyright years, print buttons and transfer-screen headings are not
transaction dates or evidence of success. No date-based checksum or reference
generation formula was inferred. Dates without an explicit timezone are handled
as configured Sudan local time (UTC+02); current supported date order is chosen
per bank adapter. Historical sample receipts are not valid purchases for new
checkout windows.

Each bank needs paired receiving-account statement examples before automatic
reference matching can be attested. Keep ambiguous currencies, masked accounts,
cropped fields, failed or pending statuses, and unrecognized layouts in review.
