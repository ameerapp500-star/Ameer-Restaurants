# Delivery roadmap

## Foundation in repository
- Arabic RTL marketing page and three neutral template previews.
- Initial tenant-aware PostgreSQL schema and RLS policies.
- Restaurant membership roles, slug validation and ownership-protection triggers.
- Email auth helper functions, tenant-scoped profile/menu data services and publication preflight.
- Public storefront renderer and responsive theme stylesheet (not yet wired to app entry point).
- Environment variable template and security/setup notes.

## Remaining milestones
1. Create/select a dedicated Supabase project; pin the JS client and wire client initialization.
2. Build auth screens and connect sign-up, sign-in, recovery and session routing.
3. Build restaurant onboarding and dashboard UI over the new tenant-safe data services.
4. Wire the public storefront renderer into `/r/:slug` routing and connect image storage.
5. Storage bucket and tenant-safe uploads.
6. Secure order submission with server-side price recalculation, rate limiting and staff order management.
7. Platform operator dashboard with trusted admin provisioning.
8. Custom domains, subscriptions, payments, analytics and localization.

## Release gate
Do not call accounts, publishing, orders, payments or dashboards live until connected to a backend and tested end-to-end using separate restaurant accounts. Do not run a production build in this implementation batch; run comprehensive build and tests at the agreed verification stage.
