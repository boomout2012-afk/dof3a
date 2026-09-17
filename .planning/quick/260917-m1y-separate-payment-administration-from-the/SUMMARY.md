# Dedicated payment administration

The payment administration page now lives under `src/app/admin`, outside the
student layout. Its own Arabic shell provides the Dof3a administration identity,
theme toggle, return-to-site link and logout. Student profile loading and subject
onboarding apply only when returning to student pages. Existing Supabase login
and server-side payment-admin membership checks remain authoritative.

Payment sections use validated `section=orders|statements|settings|audit` URLs.
The settings link is `/admin/payments?section=settings`; refresh, history and
the existing sign-in flow retain that section. Login destinations remain limited
to the fixed internal admin path or the student dashboard.

No schema, account, subscription price, bank configuration or payment processing
rules changed. The earlier payment release gates remain in effect.
