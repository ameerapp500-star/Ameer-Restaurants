# Owner-only platform admin APK

## Product boundary

There is exactly one Android APK: the platform owner's/admin's private app. Restaurant owners do not receive an APK; they continue using the existing `/dashboard` website. Customers use each restaurant's public `/r/:slug` storefront.

## Reuse the existing admin product

The APK must expose the existing platform administration experience at `/platform-admin`, not create a second admin implementation or a second database. Keep the current web console as the source of truth for admin UI and workflows. The owner APK is a mobile shell around that same authenticated console.

Existing admin capabilities discovered in the repository:
- Platform overview: restaurant totals by status and order count.
- Browse the latest 100 restaurants.
- Suspend a restaurant and restore it to draft (never silently republish).
- View the recent platform audit log.
- Create/edit subscription plans.
- Assign a trial to a restaurant.
- Schedule subscription cancellation.
- View subscription state and event history.

## Required Android integration

Use a minimal native Android WebView shell that loads the deployed HTTPS origin at `/platform-admin`. It must:
- Accept the production HTTPS origin as a build-time Gradle property; do not hardcode an unconfirmed domain.
- Reject non-HTTPS origins and navigation to hosts outside the configured exact host.
- Keep JavaScript and DOM storage enabled only for the trusted admin origin, because the current Supabase JS client uses browser storage for its persisted session.
- Keep the session inside the WebView's app-private storage; do not export tokens to Android logs, intents, clipboard, or external storage.
- Provide Android back navigation within the admin site, a clear loading/error state, and a safe retry.
- Open external links only after explicit user action and only through the system browser; do not let arbitrary pages take over the WebView.
- Never include a Supabase service-role key or any server secret in the APK. The only public client key may remain in the deployed web app.
- Do not add a second authentication flow or direct database access. The existing Supabase Auth session and admin Edge Functions remain authoritative.

A remote HTTPS WebView is intentional: the current Edge Functions enforce an exact `PLATFORM_ADMIN_ALLOWED_ORIGIN`. Loading the admin page from its real deployed origin preserves that origin policy. A local Capacitor/WebView origin such as `capacitor://localhost` would fail the current exact-origin check unless the backend CORS and origin trust model were redesigned. Do not weaken that check to make a local shell work.

## Backend and release gates

The repository currently has no Android project, no confirmed production website origin, and no activated Supabase project. The README also states that migrations, Auth configuration, Edge Function deployment, administrator bootstrap, and end-to-end checks remain pending.

Before producing a usable APK:
1. The owner selects/approves the dedicated Supabase project and the production HTTPS website origin.
2. Backend setup is completed by explicit approval; do not apply migrations or deploy functions without that approval.
3. Set the exact deployed website origin in `PLATFORM_ADMIN_ALLOWED_ORIGIN`.
4. Verify the admin web console from that origin, including that a normal restaurant account gets 403 and an authorized platform administrator can use all existing controls.
5. Add the minimal Android WebView project and configure its build-time origin from the approved HTTPS URL.
6. Build only after the owner explicitly asks to run the build; install and verify the APK on an Android phone.

## Non-goals

- No APK for restaurant owners or restaurant staff.
- No changes to the restaurant owner's `/dashboard` workflow.
- No separate admin API, admin database, or copied business logic.
- No service-role key or other privileged secret in Android code.
- No claim that the APK/backend is live or tested until the above release gates pass.
