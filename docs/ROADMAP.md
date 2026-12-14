# Delivery roadmap

## Foundation in repository
- Arabic RTL marketing page and three neutral template previews.
- Initial tenant-aware PostgreSQL schema and RLS policies.
- Restaurant membership roles and slug validation.
- Environment variable template and security/setup notes.

## Remaining milestones
1. Connect a real Supabase project; configure authentication and account recovery.
2. Restaurant onboarding: create draft tenant, select template, choose slug and identity.
3. Restaurant dashboard: profile, logo/cover, colors, menu categories, items, prices and availability.
4. Public storefront route: render published content by slug.
5. Storage bucket and tenant-safe uploads.
6. Secure order submission with server-side price recalculation, rate limiting and staff order management.
7. Platform operator dashboard with trusted admin provisioning.
8. Custom domains, subscriptions, payments, analytics and localization.

## Release gate
Do not call accounts, publishing, orders, payments or dashboards live until connected to a backend and tested end-to-end using separate restaurant accounts. Do not run a production build in this implementation batch; run comprehensive build and tests at the agreed verification stage.
