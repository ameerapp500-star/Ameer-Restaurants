# Owner-only platform admin APK

## Product boundary

There is exactly one Android APK: the platform owner's/admin's private app. Restaurant owners do not receive an APK; they continue using the existing `/dashboard` website. Customers use each restaurant's public `/r/:slug` storefront.

## Reuse the existing admin product

The APK exposes the existing platform administration experience at `/platform-admin`, not a second admin implementation or database. The current web console remains the source of truth for admin UI and workflows.

Existing admin capabilities discovered in the repository:
- Platform overview: restaurant totals by status and order count.
- Browse the latest 100 restaurants.
- Suspend a restaurant and restore it to draft (never silently republish).
- View the recent platform audit log.
- Create/edit subscription plans.
- Assign a trial to a restaurant.
- Schedule subscription cancellation.
- View subscription state and event history.

## Android implementation committed

A minimal native Android WebView shell is now present under `android/`:
- Application ID: `com.ameerrestaurants.owner`.
- Loads `/platform-admin` from a build-time HTTPS origin; no production domain is hardcoded.
- Restricts in-app navigation to the exact configured HTTPS host and port, and to `/platform-admin` only. Same-origin `/dashboard`, `/r/:slug`, homepage and other routes are opened in the system browser after a user gesture; restaurant menus and owner workflows never render inside the APK.
- Disables cleartext traffic, file access, content access, mixed content and automatic JavaScript windows.
- Keeps the Supabase browser session in the WebView's app-private storage; no service-role key or privileged secret is bundled.
- Includes progress, retry/error handling and Android back navigation.
- External HTTPS navigation is handed to the system browser only after a user gesture.

The manual workflow `.github/workflows/android-owner-apk.yml` accepts the approved HTTPS origin and produces a debug APK artifact. It has not been run. Separately, the development CI compile-only job passed on commit `5b33cfc8e8e6a3093262fc7815342b78cc671ae1` with Java 17 and Gradle 8.9; that job only compiles the Android source and does not create a distributable artifact or verify installation. The existing website build workflow remains separate.

A remote HTTPS WebView is intentional: the current Edge Functions enforce an exact `PLATFORM_ADMIN_ALLOWED_ORIGIN`. Loading the admin page from its real deployed origin preserves that origin policy. A local Capacitor/WebView origin such as `capacitor://localhost` would fail the current exact-origin check unless the backend CORS and origin trust model were redesigned. Do not weaken that check to make a local shell work.

## Backend and release gates

The dedicated Supabase project is active: the full 56-migration history is applied, all six Edge Functions are active, scheduled subscription jobs are enabled, and exactly one platform-admin account is provisioned. The latest development commit passed GitHub application verification, Android compile-only, PostgreSQL integration, full migration-chain verification and Deno typecheck; its Vercel commit status remains pending. This does not yet prove the authenticated admin website workflow or an installed Android APK. The final production HTTPS origin and production hosting choice are still release decisions; the Vercel Hobby preview is not approved as a commercial production host.

Before producing a usable APK:
1. The Supabase project and its six Edge Functions are already active; do not recreate or reapply the existing 56 migrations.
2. The owner must approve the final production HTTPS website origin and production hosting choice. Do not treat the Vercel Hobby preview as an approved commercial production host.
3. Configure the chosen host to serve the SPA entry point for direct requests to `/platform-admin`, and set the exact deployed website origin in `PLATFORM_ADMIN_ALLOWED_ORIGIN`.
4. Verify `/platform-admin` directly on that origin: signed-out access remains restricted, ordinary restaurant accounts receive 403, and the authorized platform administrator can use all existing controls.
5. Run the manual Android APK workflow only after the owner explicitly asks for a build, supplying the approved HTTPS origin.
6. Install and verify the APK on an Android phone. A workflow artifact alone is not runtime verification.

## Non-goals

- No APK for restaurant owners or restaurant staff.
- No changes to the restaurant owner's `/dashboard` workflow.
- No separate admin API, admin database, or copied business logic.
- No service-role key or other privileged secret in Android code.
- No claim that the APK/backend is live or tested until the release gates pass.
