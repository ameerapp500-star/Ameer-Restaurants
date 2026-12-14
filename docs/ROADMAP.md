# Delivery roadmap

## Foundation in repository
- Arabic RTL marketing page and three neutral template previews.
- Initial tenant-aware PostgreSQL schema and RLS policies.
- Restaurant membership roles, slug validation and ownership-protection triggers.
- Email auth helper functions, tenant-scoped profile/menu data services and publication preflight.
- Public storefront renderer and responsive theme stylesheet wired to `/r/:slug` route.
- `/dashboard` owner workspace UI wired to authentication and tenant data services.
- Supabase browser client initialized from environment variables; remains unconfigured until dedicated project is selected.
- Trusted Edge Function and SQL RPC foundation for guest orders, server-side price recalculation and rate limiting.
- Storefront cart, quantity controls and guest checkout form wired to the trusted order endpoint.
- Restaurant owner order inbox with item snapshots, totals and status updates.
- Environment variable template and security/setup notes.

## Remaining milestones
1. Create/select a dedicated Supabase project; pin the JS client and wire client initialization.
2. Configure Auth redirect URLs and email confirmation; verify account flows against separate test accounts.
3. Connect tenant-scoped image storage, upload UI and safe public image delivery.
4. Deploy the secure order Edge Function and configure its secrets; test price tampering, unavailable items and rate limits.
5. Add tenant-safe image storage and upload UI for restaurant branding and menu photos.
6. End-to-end test restaurant creation, menu management, publication, order submission and order status updates.
5. Storage bucket and tenant-safe uploads.
6. Secure order submission with server-side price recalculation, rate limiting and staff order management.
7. Platform operator dashboard with trusted admin provisioning.
8. Custom domains, subscriptions, payments, analytics and localization.

## Release gate
Do not call accounts, publishing, orders, payments or dashboards live until connected to a backend and tested end-to-end using separate restaurant accounts. Do not run a production build in this implementation batch; run comprehensive build and tests at the agreed verification stage.
