# AMEER RESTAURANTS — أمير للمطاعم

A platform for independent restaurant websites. Each restaurant chooses a starting design and owns its name, logo, colors, menu, images and prices.

## Brand
- Brand: AMEER RESTAURANTS / أمير للمطاعم
- Platform identity: deep charcoal, warm gold, ivory and a distinctive A mark.
- Restaurant sites remain independently branded; platform colors and logos are not forced onto storefronts.
- Optional discreet attribution: “Powered by Ameer Restaurants”.

## Initial design directions
1. Signature — premium and elegant.
2. Minimal — clean and contemporary.
3. Vibrant — expressive and energetic.

## Repository foundation
- Responsive Arabic RTL marketing page and three neutral template previews.
- Initial multi-tenant PostgreSQL schema in `supabase/migrations`.
- Restaurant owner/member roles, row-level security, automatic owner bootstrap and ownership protections.
- Email authentication service helpers and tenant-scoped restaurant/menu data services.
- Public storefront renderer with responsive Signature, Minimal and Vibrant theme styling.
- Restaurant slug normalization and reserved-route validation.
- Email account service and environment-based Supabase client initialization.
- Owner dashboard UI for sign-in/sign-up, restaurant creation, profile editing, menu category/item entry and publication preflight.
- `/dashboard` and `/r/:slug` route integration with the three independent storefront themes.
- Storefront cart, quantity controls and guest checkout form connected to a trusted Edge Function client helper.
- Trusted order Edge Function foundation with database-side price recalculation, restaurant/item/currency validation, atomic order snapshots and rate limiting; deployment and end-to-end tests remain pending.
- Environment variable template in `.env.example`.
- Platform architecture and delivery roadmap in `docs/`.

## Not live yet
This repository is not connected to a dedicated Supabase project. The authentication and data-service modules plus the public storefront renderer are now present as integration-ready code, but they are not wired into the marketing-page entry point and are not live. A dedicated Supabase project, pinned client dependency, auth screens, onboarding/dashboard UI, tenant-scoped image storage, server-side order processing, platform-admin tools, payments and subscriptions still require implementation and end-to-end verification.

The order tables are present, but public order writes are intentionally disabled until trusted server-side price validation and abuse protection are implemented. Do not use the initial schema as a production checkout.

## Setup
1. Create or select a dedicated Supabase project for Ameer Restaurants. Do not reuse the AMIZOK or activation projects.
2. Apply the migration in `supabase/migrations`.
3. Configure authentication, storage policies and deployment environment variables.
4. Use only a publishable/anon key in browser code. Never expose service-role or secret keys.
5. Review `docs/PLATFORM_ARCHITECTURE.md` before enabling tenant data.

## Development
```bash
npm install
npm run dev
npm run build
```

The GitHub Actions build is now manual-only. It will not run automatically on every push. Run it only at the agreed comprehensive verification stage.

Never commit credentials, API keys, access tokens or customer secrets to this public repository.
