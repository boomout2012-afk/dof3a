# Dedicated payment administration

User clarification: “login” means the administration page/payment settings, not a new authentication form.

1. Move `/admin/payments` outside the student layout. Add a dedicated Arabic administration shell with site return, theme and logout controls.
2. Make the existing payment sections addressable by validated URL query parameters, including payment settings; preserve the destination through the existing login.
3. Remove the student-profile exception that becomes unnecessary once administration has its own layout.
4. Verify permissions, student onboarding, browser navigation and responsive rendering. Push the existing feature PR and verify its Vercel preview.

Acceptance: no student navigation or profile loading in administration; current payment-admin authorization and account remain in use; settings survive refresh/back/login; student onboarding still applies in student routes.
