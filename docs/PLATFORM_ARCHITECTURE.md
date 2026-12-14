# Ameer Restaurants — platform foundation

## Roles and tenant isolation
- Platform operator: future trusted platform-wide administration.
- Restaurant owner: manages their restaurant workspace.
- Restaurant staff: access is scoped to restaurant membership and role.
- A partial unique index and database trigger enforce exactly one owner membership, matching the immutable `restaurants.owner_user_id`.
- Public visitor: reads published storefronts.

Every tenant-owned record carries a restaurant_id. Row Level Security is enabled on all tenant tables. The browser is never trusted to enforce tenant boundaries. Roles are owner, manager and editor. Owners manage the restaurant and memberships; managers manage profile, menu, publishing and order status; editors manage menu content and can view orders but cannot change their status. Order status updates are restricted by RLS to owners/managers and by column-level grants to the status column only. Platform-wide admin rights must be provisioned by trusted server-side code, never user-editable profile metadata. See docs/STAFF_PERMISSIONS.md.

## Data model
- restaurants: identity, slug, template, brand, contact and publication status.
- restaurant_members: user membership and role.
- menu_categories and menu_items: restaurant-scoped menu content.
- orders and order_items: order workflow and item snapshots.
- restaurant_domains: one owner-managed custom hostname per restaurant, with a private DNS verification challenge and subscription-plan entitlement.

Prices use integer minor units. Currency uses ISO 4217 codes.

## Implemented application modules
- `src/lib/auth-service.js`: email sign-up, sign-in, password reset, sign-out and current-user helpers. These expect an initialized Supabase client.
- `src/lib/restaurant-service.js`: tenant-aware restaurant profile, menu CRUD, publication preflight and public storefront data access.
- `src/lib/storefront.js` + `src/lib/storefront.css`: slug-based storefront renderer and responsive independent themes, wired to `/r/:slug`.
- `src/lib/dashboard-ui.js` + `src/lib/dashboard.css`: owner dashboard, account forms, restaurant creation, profile and menu editing, wired to `/dashboard`.
- `src/lib/supabase-client.js`: browser client initialized only when both environment variables are present.
- `supabase/functions/submit-order/index.ts` and `20261215010000_secure_order_submission.sql`: trusted guest-order endpoint, database-side price recalculation, item availability/tenant validation, atomic order snapshots and per-IP rate limiting. The endpoint is not yet called from the storefront cart.
- `src/lib/tenant.js`: slug normalization and route parsing.
- `supabase/migrations/20261215130000_restaurant_custom_domains.sql` and `20261215140000_owner_domain_entitlement.sql`: owner-only domain registration, plan-gated custom-domain entitlement and a private verification token registry.
- `supabase/functions/restaurant-domains/index.ts`: verifies the owner's DNS TXT challenge using a public DNS-over-HTTPS lookup; only a service-role-only database function can mark ownership verified.
- `20261215160000_staff_order_permissions.sql` restricts order status updates to owners/managers and grants authenticated clients update access to the status column only.
- `20261215170000_owner_staff_directory.sql` and `20261215180000_staff_invitations.sql` provide an owner-only staff directory, role changes, access removal, seven-day single-use invitation links, confirmed-email acceptance and invitation revocation. Invitation email delivery is manual through copied links; no email provider is configured.

The routes and client-side flows are wired, but they are not a live customer workflow until a dedicated Supabase project is configured, the migration is applied and account flows are tested end-to-end.

## Setup required before live use
1. Create a Supabase project.
2. Apply the migration in supabase/migrations.
3. Pin and install the Supabase JavaScript client, initialize it from `VITE_SUPABASE_URL` and the publishable/anon key, then wire the auth and storefront modules into application routes. Configure Auth redirects and email confirmation.
4. Configure a private Storage bucket and tenant-scoped Storage policies before image uploads.
5. Add only project URL and publishable/anon key to deployment variables.
6. Never expose a service-role or secret key in browser code.
7. Deploy `supabase/functions/submit-order` and set `ORDER_RATE_LIMIT_SALT` plus an appropriate `ORDER_ALLOWED_ORIGIN`. Apply both SQL migrations before enabling the checkout UI. The Edge Function uses the service-role secret server-side only; never expose it to the browser.
8. Complete trusted platform-admin provisioning and deployment. Subscription administration and enforcement are implemented in the repository but still require a dedicated backend deployment. Custom-domain owner registration and DNS ownership verification are implemented; frontend hosting-provider routing and TLS activation remain pending. Payment processing for restaurant subscriptions remains future work and requires an explicitly selected provider.

## Truthful status
The repository now contains the tenant-aware schema, integrated owner dashboard/storefront routes and a trusted order-processing foundation. It is not connected to a live Supabase project; committing migrations or Edge Function code does not deploy or activate them.
