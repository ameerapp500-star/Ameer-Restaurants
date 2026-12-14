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
- `src/lib/storefront.js` + `src/lib/storefront.css`: slug-based storefront renderer using the single responsive Ameer Signature template, wired to `/r/:slug`.
- `src/lib/dashboard-ui.js` + `src/lib/dashboard.css`: owner dashboard, account forms, restaurant creation, profile and menu editing, wired to `/dashboard`.
- `src/lib/supabase-client.js`: browser client initialized only when both environment variables are present.
- `supabase/functions/submit-order/index.ts` and the order migrations: the storefront cart calls this trusted guest-order endpoint. The server recalculates prices, validates item availability and tenant ownership, stores immutable item/price snapshots, applies per-IP rate limiting and idempotency, and the database rechecks subscription entitlement during order insertion. After the order is recorded, the browser opens WhatsApp with a prepared summary; the customer must press Send. Customer payment remains cash on delivery.
- `src/lib/tenant.js`: slug normalization and route parsing.
- `supabase/migrations/20261215130000_restaurant_custom_domains.sql` and `20261215140000_owner_domain_entitlement.sql`: owner-only domain registration, plan-gated custom-domain entitlement and a private verification token registry.
- `supabase/functions/restaurant-domains/index.ts`: verifies the owner's DNS TXT challenge using a public DNS-over-HTTPS lookup; only a service-role-only database function can mark ownership verified.
- `20261215160000_staff_order_permissions.sql` restricts order status updates to owners/managers and grants authenticated clients update access to the status column only.
- `20261215170000_owner_staff_directory.sql` and `20261215180000_staff_invitations.sql` provide an owner-only staff directory, role changes, access removal, seven-day single-use invitation links, confirmed-email acceptance and invitation revocation. Invitation email delivery is manual through copied links; no email provider is configured.

The routes and client-side flows are wired, including the cart-to-order Edge Function handoff. They are not a live customer workflow until a dedicated Supabase project is configured, all migrations are applied, Edge Functions are deployed, and account, checkout and role flows are tested end-to-end.

## Setup required before live use
1. Create a Supabase project.
2. Apply the migration in supabase/migrations.
3. Install the declared frontend dependencies, configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, and configure Auth redirects and email confirmation. The auth, dashboard, storefront and checkout routes are already wired in the source.
4. Configure a private Storage bucket and tenant-scoped Storage policies before image uploads.
5. Add only project URL and publishable/anon key to deployment variables.
6. Never expose a service-role or secret key in browser code.
7. Apply every migration in timestamp order before enabling live traffic. Deploy `submit-order` and `public-storefront`; set `ORDER_RATE_LIMIT_SALT`, `ORDER_ALLOWED_ORIGIN` and `STOREFRONT_ALLOWED_ORIGIN`. The Edge Function uses the service-role secret server-side only; never expose it to the browser.
8. Deploy `platform-admin`, `platform-subscriptions` and `restaurant-domains`; configure their exact allowed-origin variables; provision the first platform administrator through a trusted server-side process. Custom-domain DNS ownership verification exists, but frontend hostname routing and TLS activation remain pending. Payment processing for restaurant subscriptions remains future work and requires an explicitly selected provider.

## Truthful status
The repository now contains the tenant-aware schema, integrated owner dashboard/storefront routes and a trusted order-processing foundation. It is not connected to a live Supabase project; committing migrations or Edge Function code does not deploy or activate them.
