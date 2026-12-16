# Release security checklist

This checklist records the security boundaries that must be verified before a production launch. A source-code review is not a substitute for database, browser, and deployed-function tests.

## Verified in the current source review

- Restaurant dashboard reads are scoped to the authenticated owner or restaurant members by migration `20261215280000_restrict_restaurant_reads_to_members.sql`.
- Public storefront reads are routed through `public-storefront`; anonymous direct reads from restaurant/profile/menu tables are revoked.
- Invitation tokens are stored as SHA-256 digests in the database, removed from the dashboard URL immediately after capture, and the document declares a `no-referrer` policy.
- Staff membership writes are routed through owner-checked RPCs; invitation acceptance is the controlled insertion path.
- Order submission recalculates prices server-side, uses idempotency keys, applies rate limits, and rechecks subscription entitlement in the database transaction.
- Subscription assignment, plan capacity checks, and order acceptance use database-side checks and restaurant-scoped advisory locks.
- Authenticated direct Storage uploads/updates are disabled; uploads must pass through the role-checked server image processor. Authenticated deletes remain tenant/role-scoped.
- Storefront and domain-verification Edge Functions reject request bodies above 4 KiB before JSON parsing. Platform admin and subscription actions reject bodies above 16 KiB.

## Release blockers / required verification

### Image uploads

- A server-side processor now authenticates the caller, checks the current restaurant role, validates JPEG/PNG/WebP dimensions before decoding, enforces byte/pixel/edge limits, and re-encodes accepted images as WebP.
- Configure `IMAGE_PROCESSOR_ALLOWED_ORIGIN` to the exact dashboard origin and deploy `process-restaurant-image` before enabling uploads. Never expose the service-role key to the browser.
- Hosted Edge Functions have a 2-second CPU budget; verify real upload metrics and watch for resource-limit (`546`) responses. If processing exceeds the budget, move the image transform to a dedicated worker.
- Runtime tests remain required for malformed/truncated files, MIME/signature mismatches, animated inputs, oversized dimensions, valid samples, role separation, failed database updates, and object cleanup. Verify direct authenticated Storage INSERT/UPDATE attempts fail while the Edge Function can store normalized output.

### Custom domains

- Current domain verification proves DNS TXT control, but does not itself configure hosting routing or TLS.
- Edge Function CORS currently accepts a single configured origin. Do not enable customer custom-domain storefronts until a verified-host allowlist is designed and implemented for storefront routing and CORS.
- The allowlist must require `status = 'verified'`, reject unverified/removed hosts, and prevent a hostname from being associated with multiple restaurants.
- Verify domain removal/replacement, DNS changes, TLS provisioning, and cross-tenant hostname isolation before launch.

### Database and authorization

- Apply migrations only to a disposable Supabase project first.
- Test RLS using separate owner, manager, editor, unrelated authenticated user, anonymous user, and service-role contexts.
- Verify invitation acceptance after authenticated INSERT/UPDATE/DELETE on `restaurant_members` has been revoked.
- Verify owner immutability, role changes, storage object policies, order visibility, and subscription expiry/cancellation under concurrent requests.
- Confirm all SECURITY DEFINER functions use an empty or tightly controlled `search_path`, have explicit EXECUTE grants, and validate the authenticated actor where applicable.

### Edge Functions and browser

- Test CORS preflight and actual requests from the configured origin, a disallowed origin, and a non-browser client. Origin checks are not authentication; authorization and server-side validation must remain authoritative.
- Test missing environment variables and malformed request bodies; services must fail closed. Confirm `IMAGE_PROCESSOR_ALLOWED_ORIGIN` is set correctly and the image processor rejects unauthorized roles and oversized/malformed image data.
- Perform browser tests for storefront rendering, dashboard roles, invitations, order-to-WhatsApp flow, and admin actions.
- Review hosting response headers (CSP, HSTS, frame protections, content-type sniffing, referrer policy) at the deployed origin; HTML meta tags do not replace all HTTP response headers.

### Auth configuration and dependency supply chain

- Verify the live Supabase Auth Site URL and exact allowed redirect URLs for the production origin, `/dashboard`, and the invitation-confirmation redirect that preserves the `staff_invite` query parameter. Confirm that unapproved origins and redirect targets are rejected.
- Verify the live email-confirmation and password-recovery templates, link expiry settings, SMTP sender/domain authentication, and delivery/return links using real test accounts. Repository source cannot prove these hosted Auth settings.
- `package-lock.json` is committed (lockfile v3), and CI installs from it with `npm ci`; CI also runs `npm audit --audit-level=high`. The latest verified run reported zero vulnerabilities. Dependency ranges in `package.json` remain caret ranges, but the committed lockfile makes CI installs reproducible. Refresh dependencies deliberately and commit the matching lockfile.
- Record the deployed Supabase Auth, Postgres, and Edge Runtime versions and check applicable Supabase breaking changes/security notices before production activation.

## Release gate

Do not describe the platform as production-ready until the migration suite, authorization matrix, image pipeline, custom-domain routing decision, deployed Edge Function tests, and end-to-end browser tests have passed. Build/CI success alone is insufficient.


### Image processor orphan cleanup

- If an image object is uploaded but its database pointer is not committed, verify the processor attempts to remove the unreferenced object. If the pointer commit succeeds, cleanup must not remove the active image.


## Image upload failure cleanup

- The image processor now attempts best-effort removal of the generated WebP path when Storage reports an upload error, covering ambiguous failures where the object may have persisted despite the error response.


### Order update integrity

- Migration `20261215360000_protect_order_updates.sql` adds a database trigger that restricts authenticated order updates to owner/manager status changes only.
- The trigger rejects changes to tenant ownership, customer identity/contact/address/notes, currency, subtotal, delivery fee, total, creation timestamp, idempotency key, and request fingerprint. Existing database status-transition enforcement remains active.
- Apply and test this migration on a disposable Supabase project with owner, manager, editor, unrelated user, and service-role sessions. Verify editor and unrelated-user updates fail, owner/manager status-only updates follow the lifecycle, and direct attempts to alter financial/customer/tenant fields fail.


### Android owner APK

- Verify the APK is configured with the exact production HTTPS origin and that the origin serves `/platform-admin`; do not use a guessed host.
- Verify navigation stays on the configured host and platform-admin route. Restaurant dashboards and public storefront routes must not render inside the APK.
- Verify no cleartext, mixed content, local file/content access, broad storage permissions, or embedded service-role credentials.
- Build and install the APK only after the production origin and backend settings are ready; test sign-in, session persistence, logout, retry, external-link handling, and denied-origin redirects on a physical Android device.
- The Android build workflow is manual-only and must not be run without explicit owner approval.


## Live Supabase audit snapshot — 2026-12-16

- The connected project currently reports all six expected Edge Functions as ACTIVE. This confirms deployment status only; it does not replace request-level runtime tests.
- Live policy inspection found RLS enabled on the exposed application tables inspected. Anonymous direct reads are limited to published visible menu categories, published non-hidden menu items, and active subscription plans. Restaurant, order, membership and storage access is scoped by the corresponding authenticated policies or trusted server functions.
- The live database reports 13 warning-level findings for authenticated execution of SECURITY DEFINER RPCs. A direct privilege audit confirmed those functions have an empty search_path, no anon EXECUTE privilege, and authenticated EXECUTE only for user-facing membership, staff, category, subscription-summary and domain-owner operations. Their function bodies validate the caller's identity/restaurant role; service-only platform-admin, subscription mutation, domain-verification and order-submission RPCs remain unavailable to authenticated. Do not blindly revoke these grants: RLS policies call the membership helpers, and the dashboard uses the owner-checked RPCs. Keep this warning under review as the RPC surface evolves.
- Leaked-password protection is currently disabled in hosted Supabase Auth. Per the owner's budget decision, do not upgrade Supabase or enable paid Pro-only password-leak protection before launch. Add both to the post-launch paid-hardening checklist: activate Supabase Pro when project revenue/budget permits, enable leaked-password protection in Authentication → Settings → Password Security, then verify sign-up and password-change flows. This hosted setting is not controlled by repository migrations.
- No warning-level performance or health findings were returned by the current Supabase issue checks. Low-traffic projects can still show informational unused-index notices; do not remove indexes solely on that basis before observing production query patterns.
- The duplicate single-platform-admin unique-index migration is idempotent (IF NOT EXISTS); the live database already has the unique index. It does not require a production data change.


## Post-launch paid hardening (deferred by owner budget decision)

- Do not purchase Supabase Pro before launch.
- After launch, when project revenue/budget permits, upgrade to Supabase Pro and enable leaked-password protection together.
- Until then, keep all available free protections enabled and do not represent the deferred paid control as active.

This snapshot records read-only inspection of the connected project; it does not certify production readiness or replace the release tests listed above.

## Automated cross-feature regression coverage added — 2026-12-16

A new `tests/release-hardening-regressions.test.js` suite adds regression checks for tenant-scoped storefront queries and draft preview membership, strict bounded order requests and server-side price derivation, order idempotency, image role/signature/dimension checks and compare-and-swap cleanup, owner-only DNS TXT verification and custom-domain uniqueness, platform-admin gating, subscription-payment idempotency and exact plan-price matching, safe empty-category deletion, all eight template identifiers, order notification diffs, and client payment-key reuse/rotation.

These tests protect source-level contracts and selected pure client utilities. They do not replace disposable-database RLS tests, actual image decoding/Storage tests, DNS and TLS routing tests, real browser/mobile workflows, or live payment deployment verification. Do not mark those runtime gates complete based on this suite alone.


## Additional lifecycle regression coverage — 2026-12-16

- `tests/menu-image-template-lifecycle.test.js` adds seven checks for the category delete control, safe item reassignment before deletion, tenant-scoped empty-category RPC, image pointer compare-and-swap and restore behavior, old-image cleanup ownership, template-only persistence, and cart storage independence from visual theme selection.
- The tests verify source-level contracts only; actual Storage fault injection, category concurrency against a disposable database, and browser-based eight-template/cart regression remain manual/runtime release gates.
