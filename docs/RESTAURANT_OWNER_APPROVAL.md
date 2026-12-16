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
The migration is committed to the development branch only and has not been applied to the live Supabase project. The matching `platform-admin` and `platform-subscriptions` Edge Functions are already deployed and ACTIVE at version 12; keep their source synchronized with this branch before activation.

Activation must be a coordinated release, not a migration-only change:
1. First create and verify a Cloudflare Pages development preview from `storefront-olive-refresh`, using only the public Supabase URL and anon/publishable key. Keep `main` as the production branch and do not attach the production domain.
2. Confirm the exact preview commit, direct SPA routes, login, dashboard, and public storefront. The approval RPCs cannot be fully exercised until the migration is applied.
3. During an agreed activation window, apply only this reviewed migration, then immediately deploy the matching `platform-admin` Edge Function and promote the matching frontend build to the intended live origin. The migration revokes direct browser inserts, so leaving the old frontend live after applying it would temporarily block restaurant creation. Keep the window short and do not activate if the matching frontend is not ready.
4. Update Supabase Auth redirect allowlists and the `PLATFORM_ADMIN_ALLOWED_ORIGIN` secret only for the exact approved origin. Never expose service-role credentials in frontend variables.
5. Test a new unapproved account (direct REST insert fails), a pending applicant (cannot create a tenant), an approved applicant (can create exactly one tenant), a rejected applicant (cannot create until re-approved), the existing platform administrator, and the existing `ameer-test` tenant (unchanged and unpublished).

Do not merge to `main`, attach production DNS, or promote a preview without explicit owner approval.
