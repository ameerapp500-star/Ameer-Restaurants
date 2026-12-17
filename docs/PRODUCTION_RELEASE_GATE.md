# Ameer Restaurants production release gate

This is a release checklist, not evidence that production is configured. Do not mark a gate complete until it has been performed against the selected live project and recorded.

## Product boundaries

- One private Android APK belongs only to the platform owner.
- Restaurant owners and staff use `/dashboard` in a browser.
- Customers use `/r/:slug`, place orders through the WhatsApp handoff, and pay cash on delivery.
- All surfaces use the same application and the same dedicated Supabase project.

## Gate 1 — infrastructure approval

- [ ] Select a hosting provider suitable for commercial SaaS use; Vercel Hobby is not approved for commercial production.
- [ ] If using the prepared Cloudflare Pages fallback, follow `docs/CLOUDFLARE_PAGES_DEPLOYMENT.md` and verify a development-branch preview before any production-domain action.
- [ ] Confirm the selected provider's current free/paid limits and commercial-use terms before launch.


- [ ] Owner explicitly selects the dedicated Supabase project for Ameer Restaurants.
- [ ] Owner approves the final production HTTPS frontend origin.
- [ ] Hosting provider is selected and SPA fallback is configured for `/`, `/dashboard`, `/platform-admin`, and `/r/:slug`.
- [ ] No unrelated app's Supabase project, credentials, or database is reused.
- [ ] Production environment contains only the public frontend URL and publishable/anon key; privileged keys remain server-side.

## Gate 2 — database and backend activation

Perform only after explicit owner approval.

- [ ] Review and apply every SQL migration in timestamp order from `supabase/migrations`.
- [ ] Configure Supabase Auth, email confirmation and exact redirect URLs.
- [ ] Deploy `public-storefront`, `submit-order`, `process-restaurant-image`, `platform-admin`, `platform-subscriptions`, and `restaurant-domains`.
- [ ] Configure each function's exact allowed HTTPS origin and required server-side secrets.
- [ ] Set `PLATFORM_ADMIN_ALLOWED_ORIGIN`, `STOREFRONT_ALLOWED_ORIGIN`, `ORDER_ALLOWED_ORIGIN`, `IMAGE_PROCESSOR_ALLOWED_ORIGIN`, and `RESTAURANT_DOMAINS_ALLOWED_ORIGIN` to the intended origin where applicable.
- [ ] Verify that no service-role key is present in frontend assets, Android source, APK configuration, or browser responses.

## Gate 3 — authorization and tenant isolation

- [ ] Signed-out users cannot access private dashboard or platform data.
- [ ] Restaurant A owner/staff cannot read or modify Restaurant B data.
- [ ] Restaurant owners cannot access platform administration, platform subscription controls, or another restaurant's records.
- [ ] A normal restaurant account receives HTTP 403 from both platform Edge Functions.
- [ ] When a normal restaurant account opens `/platform-admin`, the denial screen allows sign-out and account switching; the next platform-admin login must not reuse the previous account session.
- [ ] Only the bootstrapped account in `private.platform_admins` can use platform administration.
- [ ] Direct anonymous reads of tenant tables and private storage are denied.
- [ ] Public storefront returns only published, currently entitled restaurant data and only that restaurant's visible categories/items.
- [ ] A suspended, expired, or non-entitled restaurant cannot serve its public menu or accept orders.
- [ ] Restaurant images are delivered through the signed URL flow and cannot be used to enumerate another tenant's private files.

## Gate 4 — core restaurant workflows

- [ ] Owner can register, sign in and create a restaurant.
- [ ] Password recovery email returns to `/dashboard?recovery=1`; the `PASSWORD_RECOVERY` event opens the reset form, password confirmation is required, and the new password can be used to sign in.
- [ ] Signup and staff-invitation redirects preserve the invitation token until acceptance is processed; the token is then removed from the address bar.
- [ ] Owner can edit name, logo, colors, phone/WhatsApp, address and menu content.
- [ ] Owner can create/edit categories and items, update prices/availability and upload images.
- [ ] Owner can add, rename, reorder, hide/show and safely delete empty menu categories; duplicate names and categories containing items must not expose unsafe deletion.
- [ ] A restaurant with only a few categories (for example kebab, appetizers and juices) can remove unused empty defaults without affecting other categories or menu items.
- [ ] Staff roles and invitations enforce the documented owner/manager/editor permissions.
- [ ] Publishing requires a valid current subscription and one of the eight supported storefront templates (Signature, Minimal, Vibrant, Modern, Classic, Luxury, Rustic, Fresh).
- [ ] Switch between supported templates and verify restaurant identity, categories, menu items, prices, cart, and historical orders remain unchanged.
- [ ] Customer can open a published restaurant route directly, browse its menu, build a cart and submit a valid order.
- [ ] Server recalculates all prices and snapshots the order; client-supplied prices are never trusted.
- [ ] Duplicate idempotency key does not create a duplicate order.
- [ ] Invalid item, unavailable item, expired subscription, invalid restaurant and rate-limited order are rejected.
- [ ] WhatsApp handoff contains the confirmed order summary; customer payment remains cash on delivery.

## Order entitlement concurrency regression

- [ ] Attempt to insert an order for a restaurant with no current subscription; the database trigger rejects it.
- [ ] Attempt to insert an order after the subscription period end; the database trigger rejects it.
- [ ] Race order insertion against subscription expiry/cancellation; the order and subscription update serialize on the subscription row, so no order is accepted after expiry has committed.
- [ ] Verify a valid trialing/active subscription still permits order insertion and the order transaction completes normally.

## Gate 5 — platform administration and subscriptions

- [ ] Platform owner can view totals, latest restaurant records and audit history.
- [ ] Suspend action blocks public storefront and new orders.
- [ ] Restore action returns a restaurant to draft, never directly to published.
- [ ] Plan creation/editing validates currency, interval, price and entitlements.
- [ ] Plan limit reductions below current subscribed usage are rejected.
- [ ] Trial assignment is atomic, limited to 1–90 days, and cannot replace a current subscription.
- [ ] Cancellation is scheduled at period end and creates an event record.
- [ ] Subscription expiry and entitlement checks behave correctly at period boundaries.

## Gate 6 — website direct-route checks

- [ ] Open `/platform-admin` in a fresh browser tab; it loads without first visiting the homepage.
- [ ] Open `/dashboard` in a fresh browser tab; it loads without a server 404.
- [ ] Open a real `/r/:slug` route in a fresh browser tab.
- [ ] Refresh each route and verify it remains on the intended application screen.
- [ ] Verify the website works on mobile viewport and Arabic RTL layout.
- [ ] Verify dashboard new-order alerts and order-status refresh while the dashboard is open; confirm the UI clearly reports connectivity failures and recovers without losing cart/order data.
- [ ] Confirm the alert mechanism is dashboard-session polling, not a push notification when the browser is closed.

## Gate 7 — owner APK

- [ ] Verify the website admin console and authorization before building Android.
- [ ] Build only after the owner explicitly requests it and approves the exact HTTPS origin.
- [ ] Install the debug APK on the owner's Android phone.
- [ ] Verify login, session persistence, logout, Back, keyboard resize, network retry and TLS rejection.
- [ ] Verify external hosts never render inside the WebView.
- [ ] Keep the debug artifact private; a public release needs a separately protected signing key and release build.

## Current repository status

The dedicated live Supabase project `pmfjecfmmhdoqkrfchng` is active. Its 56 migrations are applied, all six Edge Functions are active, two subscription cron jobs are enabled, and the intended single platform-admin account is provisioned. The development preview is hosted on Cloudflare Pages; Vercel is currently rate-limited by the free-plan daily deployment cap. The live `platform-admin` function is version 12 and does not yet implement the newer development UI's aggregate overview, restaurant list, audit data, or suspend/restore actions. The Cloudflare preview homepage and direct admin login route have been checked; authenticated admin actions, owner dashboard flows, draft preview with the real owner session, customer order lifecycle, APK artifact/install, production hosting approval, and final route/headers checks remain unverified. `main` is unchanged and unprotected; do not merge or deploy production without explicit approval. A successful CI run or preview is not production release evidence.

## Restaurant owner verification gate

Before any public launch, apply `20261216180000_restaurant_owner_application_gate.sql` and deploy the matching `platform-admin` Edge Function and frontend from `storefront-olive-refresh`. Verify that visitors can browse only; an unapproved account cannot insert a restaurant directly or create one through the RPC; pending applications are visible only to their owner and platform administration; approval enables one tenant creation and is consumed atomically; rejected applicants can correct and resubmit; and the existing `ameer-test` remains a private draft. The migration is source-only until explicitly applied to Supabase.
