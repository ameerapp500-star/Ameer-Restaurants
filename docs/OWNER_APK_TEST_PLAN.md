# Owner APK verification checklist

This checklist is for the single private platform-owner APK. It is not an APK for restaurant owners.

## Before the first build

- [ ] Approve the final production HTTPS origin and production hosting choice.
- [ ] Confirm the selected production host serves the Vite single-page app fallback for direct `/platform-admin` requests.
- [ ] Configure the exact production origin in `PLATFORM_ADMIN_ALLOWED_ORIGIN` after the host is selected.
- [x] Dedicated Supabase project, 56 migrations, six Edge Functions, and scheduled subscription jobs are already active.
- [x] The single platform-admin row is provisioned for the intended administrator account.
- [ ] Verify the authorized owner can sign in to the website admin console before building the APK.

## Website authorization checks

- [ ] Signed-out visitor sees the restricted login form.
- [ ] A restaurant owner/staff account cannot access platform data or actions (Edge Functions return 403).
- [ ] The authorized platform owner can view restaurant counts, latest restaurants and audit records.
- [ ] Suspend and restore operations work and create audit entries.
- [ ] Plan creation/editing, trial assignment and cancellation scheduling work.
- [ ] Subscription history and current states load correctly.
- [ ] A failed subscriptions service is shown as a partial service failure and does not silently fabricate data.

## Android installation checks

- [ ] APK installs on a supported Android phone and launches.
- [ ] The app opens the exact approved `/platform-admin` origin.
- [ ] Sign-in works and the session survives closing/reopening the app.
- [ ] Logout clears the Supabase session.
- [ ] Android Back navigates within the admin page and exits only at the root.
- [ ] Keyboard resizes the login screen without hiding the submit button.
- [ ] Retry works after airplane mode / temporary network failure.
- [ ] Invalid TLS certificates are rejected; no certificate bypass is offered.
- [ ] A different host cannot load inside the WebView; user-clicked external HTTPS links open in the system browser.
- [ ] Same-origin `/dashboard`, `/r/:slug`, `/`, and other non-admin routes never render inside the APK; user-clicked links open in the system browser.
- [ ] No service-role key, database password, access token or other privileged secret is present in the APK or logs.

## Restaurant dashboard currency checks

- [ ] Create a restaurant using IQD and confirm new menu item prices accept whole dinars only (step 1) and display without fractional dinars.
- [ ] Create a restaurant using USD and confirm menu item prices accept two decimal places.
- [ ] Create a restaurant using KWD and confirm menu item prices accept three decimal places.
- [ ] Edit an existing menu item in each currency and verify the saved minor-unit amount matches the displayed amount.
- [ ] Verify empty, negative, non-finite and excessively large prices are rejected by the shared currency conversion helper.
- [ ] Verify platform plan prices and restaurant menu prices both use the shared currency utility without changing their stored minor-unit values.
- [ ] Confirm a restaurant currency cannot be changed after menu items exist.

## Restaurant order lifecycle checks

- [ ] A new order can move only to confirmed or cancelled.
- [ ] A confirmed order can move only to preparing or cancelled.
- [ ] A preparing order can move only to ready or cancelled.
- [ ] A ready order can move only to completed or cancelled.
- [ ] Completed and cancelled orders cannot be reopened or changed.
- [ ] Two staff sessions changing the same order cannot overwrite a newer status; stale updates are rejected.
- [ ] Verify the same transition restrictions are enforced by the database trigger after migration `20261215350000_order_status_transitions.sql` is applied to a disposable test database.

## Restaurant profile input validation

- [ ] Reject malformed phone and WhatsApp numbers, overlong descriptions/addresses, and non-HTTPS external image URLs in service-level tests.

## Release boundary

The debug APK artifact is only for controlled phone testing. Do not distribute it publicly. Public release requires a separately approved signing key, secure signing configuration, versioning and a release build. Never commit the signing key or its password to this repository.

## Current state

The Android source and manual APK artifact workflow are committed. On development commit `98b3abe6fffae53e2431f5e55a70f07f22e264f9`, the Android compile-only CI job passed using Java 17 and Gradle 8.9; it did not produce a distributable APK artifact or install the app on a phone. The same commit passed application verification, Deno Edge Function typecheck, PostgreSQL integration, and full migration-chain verification. Vercel is rate-limited by its free-plan daily deployment cap; the Cloudflare Pages development preview is available, but its exact deployment revision must be checked after each push. The live Supabase project has 56 migrations applied, all six Edge Functions active, two scheduled subscription jobs active, and one platform-admin account provisioned. Important live/frontend mismatch: `platform-admin` is deployed at version 12, which returns only pending applications; the current development UI also expects overview stats, restaurant rows, audit records, and suspend/restore actions. Do not deploy the newer function without explicit owner approval. Authenticated browser end-to-end checks, manual APK artifact creation, Android installation checks, and final production-host approval remain pending. Do not treat CI as proof of those runtime checks.


## Guest checkout contact validation

- [ ] Guest checkout rejects alphabetic phone values and phone numbers outside 5–20 digits; accepts formatted international numbers.


## Storage ownership validation

- [ ] Image removal rejects malformed IDs, mismatched target kinds, and storage paths outside the selected restaurant/item namespace before clearing a database pointer.


## Menu image deletion lifecycle

- [ ] Deleting a menu item removes only its current tenant-owned image; concurrent image replacement is not deleted, and a failed Storage delete restores the image pointer for retry.

## Guest order API type validation

- [ ] `submit-order` rejects an array or primitive JSON body.
- [ ] `submit-order` rejects object/array/number values for restaurant slug, customer name, phone, and idempotency key.
- [ ] Optional delivery address and notes may be omitted or supplied as strings; object/array/number values are rejected.
- [ ] Valid string fields continue through phone, length, UUID, item, subscription, and rate-limit checks.

## Restaurant staff invitation and role security

- [ ] Only the restaurant owner can create, list, and revoke staff invitations; manager/editor RPC attempts are rejected.
- [ ] Invitations accept only manager/editor roles; attempts to invite an owner are rejected.
- [ ] Invitation tokens are returned once, stored only as SHA-256 hashes, and cannot be reused after acceptance.
- [ ] An invitation is accepted only by a signed-in account with a confirmed email matching the invited address, case-insensitively.
- [ ] An expired or revoked invitation is rejected; reissuing an invitation invalidates the previous token.
- [ ] A second concurrent acceptance of the same invitation creates at most one membership.
- [ ] A user who already belongs to the restaurant cannot accept another invitation to duplicate membership.
- [ ] Direct authenticated INSERT/UPDATE/DELETE on restaurant_members is denied; membership changes go through the owner-checked RPCs or invitation acceptance.
- [ ] Owners cannot be demoted or removed through staff-management RPCs.
- [ ] Managers/editors cannot change staff roles or remove members; owners can assign only manager/editor roles.
- [ ] Staff capacity is enforced under concurrent invitations/acceptances and does not count an owner as a staff slot.
- [ ] Changing manager to editor (or editor to manager) in the same restaurant does not consume another staff slot.

## Restaurant image upload client validation

- [ ] Reject unsupported MIME types before invoking the image processor.
- [ ] Reject file contents whose JPEG/PNG/WebP signature does not match the declared MIME type.
- [ ] Reject empty images and images larger than 5 MiB before network access.
- [ ] Confirm a correctly signed supported image is forwarded as multipart form data to `process-restaurant-image`.
- [ ] On the deployed function, verify malformed/truncated image decoding, dimensions, role authorization, upload cleanup after database compare-and-swap conflicts, and old-image cleanup failures.

## Processed image path ownership validation

- [ ] Accept a processed WebP path only when it belongs to the requested restaurant and asset target.
- [ ] Reject a response path scoped to a different restaurant.
- [ ] Reject a response path in the wrong asset folder (logo, cover, or selected menu item).
- [ ] Reject malformed/non-UUID filenames and non-WebP paths.
- [ ] Confirm rejected response paths are surfaced as errors and are never saved to restaurant/menu records.

## Guest checkout client type validation

- [ ] Reject non-string restaurant slug, customer name, customer phone, delivery address, notes, and idempotency key without coercion.
- [ ] Reject non-string menu item IDs and non-number quantities.
- [ ] Confirm valid strings and integer numeric quantities continue to submit only menu item IDs and quantities; never accept client-supplied prices.

## Public storefront request validation

- [ ] Reject missing, array, object, numeric, and boolean `slug` values with HTTP 400; do not coerce them to strings.
- [ ] Accept only normalized restaurant slugs matching the 3–60 character lowercase slug contract.
- [ ] Confirm a valid published restaurant returns only its visible categories and non-hidden items, with signed image URLs and no private storage paths in the response.
- [ ] Confirm draft, suspended, or subscription-expired restaurants return no public storefront data.

## Platform subscription admin API type validation

- [ ] Reject null, array, and primitive JSON request bodies before reading action fields.
- [ ] For `save_plan`, reject non-string name/code/description/interval/currency, non-boolean flags, string numeric values, malformed feature arrays, and unknown fields.
- [ ] For cancellation and trial assignment, require UUID identifiers as strings and reject extra fields or numeric/object identifier coercion.
- [ ] Confirm valid requests from the owner APK admin form still save plans, schedule cancellation, and assign trials.
- [ ] Confirm non-platform-admin sessions remain denied before any service-role operation.

## Platform action and image processor request boundaries

- [ ] Platform admin status actions reject primitive/array/null bodies, non-string restaurant IDs/actions, and unexpected fields before invoking the privileged RPC.
- [ ] Image processor rejects non-text restaurant/kind/menu-item form fields, duplicate required fields, duplicate menu-item IDs, and unknown multipart fields.
- [ ] Image processor accepts exactly one uploaded file field and continues enforcing image MIME, signature, dimensions, membership role, and target-row ownership.
- [ ] Verify failed image pointer compare-and-swap removes the newly uploaded object; verify successful replacement attempts cleanup only for a prior path owned by the same restaurant and target.

## Domain verification and public storefront lookup boundaries

- [ ] Domain verification rejects null, primitive, array, and non-object JSON bodies; rejects non-string or malformed restaurant IDs and unexpected fields before membership lookup.
- [ ] Domain verification still requires a valid authenticated owner membership and a registered domain before DNS lookup/finalization.
- [ ] Public storefront lookup accepts only an object containing one string `slug`; rejects arrays, primitives, non-string slugs, and unexpected request fields.
- [ ] Public storefront returns no menu data for unpublished restaurants or restaurants without a current subscription; confirm returned categories/items are limited to visible categories and non-hidden items.

## Restaurant profile and menu service input types

- [ ] Restaurant profile helpers reject numbers, objects, and arrays for text, phone, and image URL fields before database writes.
- [ ] Menu category names reject non-string values instead of coercing them to text.
- [ ] Menu item prices must be safe integer numbers in minor currency units; numeric strings are rejected.
- [ ] Optional menu currency must be text and match the restaurant currency.
- [ ] Confirm the dashboard continues to pass numeric minor-unit prices and valid text fields for create/edit flows.


## Storage asset identifier type validation

- [ ] Browser storage helpers reject numeric, object, array, and null restaurant identifiers before invoking Supabase.
- [ ] Menu-item asset operations reject non-string menu item identifiers without coercion; valid UUID strings continue through tenant-scoped checks.


## Guest order and image request boundary hardening

- [ ] Guest order endpoint rejects unexpected top-level JSON keys while accepting all documented required and optional fields.
- [ ] Guest order endpoint rejects malformed content-length values and bodies exceeding the configured byte limit.
- [ ] Image processor rejects non-finite, negative, and malformed declared content lengths; verify actual streamed-byte limit remains enforced when the header is absent or inaccurate.


## Subscription plan save action integrity

- [ ] Owner APK subscription helper always sends the fixed `save_plan` action and never allows caller data to override it.
- [ ] Reject unexpected plan properties, including `action`, `restaurant_id`, and unrelated identifiers, before invoking the subscription Edge Function.
- [ ] Confirm create and update requests preserve all documented plan fields and return the saved plan.


## Restaurant profile and menu input type boundaries

- [ ] Restaurant creation rejects non-text slug/currency/brand values and unsupported locale values before database writes.
- [ ] Restaurant profile updates reject invalid currency, locale, and non-text brand colors before database writes.
- [ ] Menu category saves reject non-text descriptions, non-integer/negative ordering, and non-boolean visibility values.
- [ ] Menu item saves reject unsupported status values and invalid ordering values before database writes.
- [ ] Domain registration and staff invitation helpers reject non-text hostnames/emails before RPC calls.


## Service payload allowlist checks

- [ ] Restaurant creation/profile, menu category and menu item service helpers reject null, arrays, primitives and unexpected fields before writes.
- [ ] Tenant identifiers and privileged fields cannot be injected through extra client payload keys.


## Checkout compatibility regression

- [ ] Guest checkout forwards `delivery_address` when the camelCase `deliveryAddress` field is omitted; verify both supported input naming styles preserve the address.


## Restaurant publication input validation

- [ ] Publish and unpublish actions accept only explicit boolean values; strings, numbers, null, objects and arrays must be rejected before database reads or writes.


## Image upload ambiguous failure cleanup

- [ ] Simulate or inspect an upload request that returns a Storage error after a possible object write; confirm the generated WebP path is removed best-effort and no active image pointer is changed.
