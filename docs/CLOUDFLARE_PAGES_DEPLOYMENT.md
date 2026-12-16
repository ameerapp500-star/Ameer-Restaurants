# Cloudflare Pages fallback hosting

## Why this exists

This Vite application is a static single-page app. Cloudflare Pages can build it from GitHub without changing the Supabase backend. This is a hosting fallback and preview path; committing these files does not create a Cloudflare account, connect GitHub, or deploy a site.

Official Cloudflare Vite settings:
- Framework preset: Vite
- Root directory: `/`
- Build command: `npm run build`
- Build output directory: `dist`
- Node version: `24` (set `NODE_VERSION=24`)
- Build environment variables:
  - `VITE_SUPABASE_URL` = the dedicated Ameer Restaurants Supabase project URL
  - `VITE_SUPABASE_ANON_KEY` = that project's publishable/anon key only
- Never add `service_role`, secret API keys, or database passwords to build variables prefixed with `VITE_`.

The `public/_redirects` file provides the SPA fallback so direct visits and refreshes to `/dashboard`, `/platform-admin`, and `/r/:slug` return `index.html`. The `public/_headers` file applies baseline browser security headers and conservative cache rules. Review the final response headers on the deployed origin before launch.

## Safe Git integration setup

1. In Cloudflare, open **Workers & Pages → Create application → Pages → Connect to Git**.
2. Authorize access to only `ameerapp500-star/Ameer-Restaurants` if the GitHub permission screen allows repository selection.
3. Select the repository and configure the Vite settings above.
4. Set `main` as the production branch. Do not set `storefront-olive-refresh` as production.
5. Add the two public frontend environment variables in the Preview environment only for the first verification deployment. Use the dedicated Ameer Restaurants Supabase URL/key, never credentials from AMIZOK, Ameer Screens, or Lolo.
6. Deploy/preview the development branch `storefront-olive-refresh` and test its unique `.pages.dev` URL. Do not attach the public production domain or promote this preview.
7. Verify direct navigation and refresh for `/`, `/dashboard`, `/platform-admin`, and a draft preview restaurant route. Confirm the browser never receives a privileged Supabase key.
8. Keep the Cloudflare production branch set to `main`. Production domain attachment and production environment variables require the owner's explicit launch approval.

## Capacity and commercial-use checks

Cloudflare's published Pages Free limits currently include 500 builds per month, one concurrent build, 100 custom domains per project, and a 20-minute build timeout. These limits are not a guarantee of unlimited production capacity. Check the current plan, service terms, usage dashboard, and suitability for the intended commercial use before accepting paying restaurants.

Vercel Hobby is documented as personal/non-commercial only. Do not use the existing Hobby deployment as the production host for a paid restaurant SaaS. It can remain an internal development preview only if the account's usage and terms permit it.

## What this does not activate

Cloudflare Pages only hosts the frontend. It does not:
- apply Supabase SQL migrations;
- deploy or configure Supabase Edge Functions;
- set Auth redirect URLs, CORS origins, or server-side secrets;
- configure wildcard/custom restaurant domain routing or managed TLS for each restaurant;
- verify staff authorization, order creation, image processing, or subscriptions against live services.

After a preview is created, update the corresponding Supabase Auth redirect allowlist and Edge Function allowed-origin secrets only after explicit approval. Do not change production DNS, production Supabase settings, or live customer data during preview setup.
