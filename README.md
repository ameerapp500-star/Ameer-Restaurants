# AMEER RESTAURANTS — أمير للمطاعم

- Plan-capacity safety: `20261215270000_guard_plan_limit_reductions.sql` rejects menu/staff limit reductions below current subscribed-restaurant usage and serializes new or reactivated subscriptions against plan edits.

A platform for independent restaurant websites. Every restaurant starts from one official, elegant and responsive website template, presented as a reviewable sample for restaurant owners. Its name, logo, colors, menu, images and prices are customized to the owner's requests.

## Brand
- Brand: AMEER RESTAURANTS / أمير للمطاعم
- Platform identity: deep charcoal, warm gold, ivory and a distinctive A mark.
- Restaurant sites remain independently branded; platform colors and logos are not forced onto storefronts.
- Optional discreet attribution: “Powered by Ameer Restaurants”.

## Official website template
- One official responsive template: Ameer Signature.
- The restaurant owner reviews the sample and requests changes; the platform operator applies and records the approved changes for that restaurant.
- Each restaurant keeps its own name, logo, colors, menu, images and prices.

## Repository foundation
- Responsive Arabic RTL marketing page and one official restaurant website sample.
- Initial multi-tenant PostgreSQL schema in `supabase/migrations`.
- Restaurant owner/member roles, row-level security, automatic owner bootstrap and ownership protections.
- Email authentication service helpers and tenant-scoped restaurant/menu data services.
- Public storefront renderer with the single responsive Ameer Signature template.
- Restaurant slug normalization and reserved-route validation.
- Email account service and environment-based Supabase client initialization.
- Owner dashboard UI for sign-in/sign-up, restaurant creation, profile editing, menu category/item entry, item editing, price/availability changes, item deletion, publication controls and order inbox/status management.
- `/dashboard` and `/r/:slug` route integration with the single official storefront template.
- Storefront cart and guest checkout that securely records the order, then opens WhatsApp with the order summary; customers pay cash on delivery only.
- Trusted order Edge Function foundation with database-side price recalculation, restaurant/item/currency validation, atomic order snapshots and rate limiting; deployment and end-to-end tests remain pending.
- Private tenant-scoped image storage migration and role-scoped Storage policies; dashboard uploads now pass through an authenticated server-side image processor that normalizes JPEG/PNG/WebP to WebP.
- Public storefront Edge Function that returns only published restaurant content and short-lived signed URLs for private images.
- Authenticated `process-restaurant-image` Edge Function: checks database-backed membership roles, caps request/file dimensions, decodes and re-encodes accepted images as WebP before storing them.
- Restricted `/platform-admin` console with database-backed operator roles, aggregate platform overview, restaurant suspension/restoration and atomic audit logging.
- Environment variable template in `.env.example`.
- Owner-only custom-domain registration with plan entitlement checks and DNS TXT ownership verification; frontend hosting routing and TLS activation remain pending.
- Owner-only staff directory with manager/editor role changes and access removal; secure seven-day single-use invitation links require a confirmed matching email and can be revoked. Order status updates are restricted to owners/managers and the status column only. Invitation links are copied and shared manually; automatic email delivery is not configured.
- Staff role boundaries and permissions are documented in `docs/STAFF_PERMISSIONS.md`.
- Platform architecture, custom-domain setup and delivery roadmap in `docs/`.

## Current activation status
The dashboard, authentication helpers, restaurant/menu services, `/dashboard` and `/r/:slug` routes, storefront cart and checkout UI are implemented in the repository. They are not live until a dedicated Supabase project is selected, the SQL migrations are applied, Auth is configured, and the Edge Function is deployed.

Guest orders are processed by a trusted Edge Function and SQL functions that recalculate prices from the database, verify item availability and restaurant ownership, snapshot order details, and apply rate limiting. Public browser-side order inserts remain disabled. The owner dashboard includes an order inbox with manual refresh, new-order count and status controls, but these depend on the database and order function being activated.

Still pending: selecting a dedicated Supabase project, applying all migrations in timestamp order, configuring Auth and frontend secrets, deploying `public-storefront`, `process-restaurant-image`, `submit-order`, `platform-admin`, `platform-subscriptions` and `restaurant-domains`, bootstrapping the first platform administrator, and completing end-to-end verification. Subscription plans, database-enforced menu/staff entitlements, subscription-gated publishing/storefront/orders, owner subscription status, scheduled cancellation and owner-only custom-domain TXT ownership verification are implemented in the repository but are not live until configured and deployed. Custom-domain ownership verification does not yet activate frontend hosting, hostname routing or TLS; see `docs/CUSTOM_DOMAINS.md`. Customer food orders use WhatsApp handoff and cash on delivery only; online customer payments are not part of the ordering flow. Image upload and signed-delivery code is committed but is not active until backend setup is completed. Committing source code does not deploy or activate backend services.

## Setup
1. Create or select a dedicated Supabase project for Ameer Restaurants. Do not reuse other projects.
2. Apply migrations in `supabase/migrations` in timestamp order.
3. Configure Auth redirects and email confirmation.
4. Deploy `supabase/functions/submit-order`, `supabase/functions/public-storefront`, `supabase/functions/process-restaurant-image`, `supabase/functions/platform-admin`, `supabase/functions/platform-subscriptions` and `supabase/functions/restaurant-domains`; set `ORDER_RATE_LIMIT_SALT`, `ORDER_ALLOWED_ORIGIN`, `STOREFRONT_ALLOWED_ORIGIN`, `IMAGE_PROCESSOR_ALLOWED_ORIGIN`, `PLATFORM_ADMIN_ALLOWED_ORIGIN` and `RESTAURANT_DOMAINS_ALLOWED_ORIGIN` to their exact origins as applicable.
5. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the frontend environment.
6. Use only a publishable/anon key in browser code. Never expose service-role or secret keys.
7. Review `docs/PLATFORM_ARCHITECTURE.md` and `docs/PLATFORM_ADMIN_SECURITY.md` before enabling tenant data or provisioning the first platform administrator.

## Development
```bash
npm install
npm run dev
npm run build
```

GitHub Actions verification runs automatically for pushes to any branch and pull requests targeting `main` or `storefront-olive-refresh`. A successful workflow verifies dependency installation, the configured audit checks, automated tests and the production build; it does not deploy the production site.

Never commit credentials, API keys, access tokens or customer secrets. Keep local `.env` files out of Git; only sanitized examples such as `.env.example` may be committed.


## Recent hardening
- Database hardening: changing a staff member between manager/editor does not consume another staff slot; authenticated direct Storage writes are disabled and image upload roles are enforced by the server processor (editors: menu images; owners/managers: branding and menu images).
- Plan edits are guarded against lowering menu/staff limits below the current usage of subscribed restaurants; reductions are rejected until usage is brought within the new limits.
- Subscription/order transaction guards: trial assignment uses an atomic service-role-only RPC, and order insertion rechecks current subscription entitlement under the per-restaurant advisory lock.
- Storefront rendering uses a generic error message instead of injecting backend error text into HTML.
- Restaurant theme colors are validated again at render time before being used as CSS variables.
- Staff invitation token generation and hashing explicitly qualify pgcrypto functions in the `extensions` schema.
- The public homepage presents the single sample as an owner-review demo; it no longer stores prospective customer emails locally as if a signup had occurred.

- Restaurant owner verification gate: public visitors can browse and register, but creating a restaurant tenant requires an approved business application. See `docs/RESTAURANT_OWNER_APPROVAL.md`; migration and Edge Function activation remain pending.
