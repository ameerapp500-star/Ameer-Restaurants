# Restaurant owner application and approval gate

AMEER RESTAURANTS is for owners or authorized managers of real restaurant businesses. Visitors may browse the public platform and sample storefront, and may register an account, but cannot create a restaurant tenant until the platform administrator approves a business application.

## Applicant flow
1. The signed-in applicant submits the business name/type, city, physical address, contact phone, optional HTTPS evidence link, and explanatory verification notes.
2. The application remains pending. The applicant can view its status but cannot create a restaurant.
3. The platform administrator reviews the information and may approve or reject it, optionally recording a reason.
4. After approval, the owner can create a restaurant tenant. Approval is consumed atomically when the tenant is created.
5. Rejected applicants may submit a corrected application. Owners who already created one restaurant may submit a separate application for another restaurant. A pending or approved application blocks duplicate open applications; each approval creates one tenant and is consumed once.

A website or social profile is not mandatory. If no online presence exists, the administrator must verify physical business/contact details manually before approval.

## Security enforcement
- RLS permits applicants to read only their own application.
- Clients cannot directly insert or modify application rows.
- Direct authenticated inserts into `public.restaurants` are revoked and the former insert policy is removed.
- Submission and tenant creation use authenticated SQL functions.
- Tenant creation checks `auth.uid()`, locks an approved application belonging to that user, requires the new website name to match the approved business name, creates the tenant and consumes approval in one transaction.
- Application review is a service-role-only SQL function called by the existing platform-admin Edge Function after its database-backed administrator check.
- The UI is not the security boundary; direct API calls are blocked by database permissions and function checks.

## Activation and release

The owner-approval migration is already applied to the linked Supabase project as migration version `20261216152619` (`restaurant_owner_application_gate`). Do not apply it again. The live `platform-admin` and `platform-subscriptions` Edge Functions are ACTIVE at version 12, and their deployed `index.ts` sources match this development branch.

The database currently reports one platform administrator, six active subscription plans, one existing draft restaurant, no published restaurants, and no submitted owner applications. The existing draft must remain unpublished. The six plans retain their configured IQD monthly/yearly prices; annual prices equal ten monthly payments for twelve months.

The remaining release gate is frontend hosting and end-to-end verification:
1. Verify a Cloudflare Pages preview built from the exact `storefront-olive-refresh` commit. Keep `main` as the production branch and do not attach or change production DNS.
2. Confirm the preview's direct SPA routes, signup/login, owner application form, pending status, admin review screen, subscription dashboard, existing `ameer-test` draft preview, and public storefront routing.
3. Use a controlled test account and a real test restaurant application to verify the full lifecycle: unapproved account cannot create a tenant; pending application cannot create a tenant; admin approval permits exactly one draft tenant; rejection blocks creation; re-approval is required before another attempt. Remove only test records created for this test after verification, never existing restaurant data.
4. Confirm the exact preview origin is allowed by Supabase Auth redirects and the Edge Function origin configuration. Do not broaden origins or expose service-role credentials.
5. Keep the six Edge Functions active and verify owner ordering, WhatsApp + cash-on-delivery submission, subscription enforcement, and admin-only plan/payment actions against the preview.

Do not merge to `main`, promote a preview to production, change production DNS, or publish `ameer-test` without explicit owner approval.
