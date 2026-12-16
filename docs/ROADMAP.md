# Delivery roadmap

## Implemented in the repository
- Added responsive template preview cards in the restaurant identity editor, with clear selected state and compact two-column mobile layout.
- Eight selectable restaurant storefront templates (Signature, Minimal, Vibrant, Modern, Classic, Luxury, Rustic, Fresh) now share the same tenant-safe storefront, menu, cart and checkout logic. Owners can change templates from the profile editor without changing restaurant/menu/order data; server-side database constraint and service validation restrict values to the supported library.
- Publication toggles and existing menu-item edits now disable their submit controls while writes are pending, preventing duplicate publish/unpublish actions and repeated item updates.
- Corrected signup phone normalization so formatted international numbers are validated and digit-counted correctly; added regression tests for formatted and too-short values. Restaurant profile saves, staff invitations, and domain registration now guard against duplicate submissions while requests are in flight.
- Signup and sign-in submission controls now lock during the in-flight request to prevent rapid repeat taps; signup metadata validates owner name and international phone formatting before Auth is called, with automated regression coverage.
- Latest database hardening: `20261215230000_fix_staff_role_limit.sql` avoids consuming a new staff slot on an in-place manager/editor role change; `20261215240000_align_storage_staff_permissions.sql` disables direct authenticated Storage uploads/updates and retains role-scoped deletes; `20261215250000_atomic_trial_assignment.sql` serializes trial grants and expires ended periods before checking current subscriptions; `20261215260000_enforce_subscription_on_order_insert.sql` rechecks entitlement in the order transaction; `20261215270000_guard_plan_limit_reductions.sql` rejects plan-cap reductions below existing subscribed-restaurant usage and serializes subscription assignment with plan edits.
- Arabic RTL marketing page and one official Ameer Signature website sample, explicitly presented for in-person restaurant-owner review and change requests.
- Multi-tenant PostgreSQL schema, row-level security, restaurant roles and owner-protection triggers.
- Email sign-up, sign-in, password recovery and session helpers.
- Supabase browser client initialized from environment variables.
- Owner dashboard at `/dashboard`: restaurant creation, profile/brand editing, menu category creation and editing (name, description, visibility and display order), menu item creation/editing, price and availability changes, item image uploads and deletion, publication controls and order inbox with manual refresh, new-order count and status updates.
- Public restaurant route at `/r/:slug` using the eight selectable storefront templates (Signature, Minimal, Vibrant, Modern, Classic, Luxury, Rustic, Fresh). Each restaurant keeps its own selected template and brand settings; changing the template does not change menu, cart, checkout or order records.
- Storefront cart, quantity controls, secure order registration, WhatsApp handoff to the restaurant and cash-on-delivery only (no online customer payment).
- Trusted guest-order Edge Function and SQL RPCs for database-side price recalculation, item availability/tenant/currency validation, order snapshots and per-IP rate limiting. The hosted Edge Function derives the rate-limit identity from `cf-connecting-ip` only; it rejects requests when that trusted edge header is absent and never trusts a caller-prepended first `x-forwarded-for` value. The SQL response also returns server-priced item snapshots so the WhatsApp handoff cannot display stale browser prices; when older backend code is present, the fallback lists item names/quantities without asserting stale line prices. Order retries now use a per-checkout idempotency UUID, a tenant-scoped unique key and request fingerprint; the SQL transaction serializes matching retries, returns the original order, and consumes the rate-limit allowance only once after server-side validation.
- Private tenant-scoped image storage with role-scoped Storage policies and a server-side image processor that validates dimensions, decodes supported formats and re-encodes uploads as WebP; configure and runtime-test the processor before release.
- Dashboard upload controls for restaurant logos, covers and saved menu-item photos; uploads now go through the authenticated `process-restaurant-image` Edge Function instead of direct browser-to-Storage writes.
- Public storefront Edge Function that returns published content and expiring signed URLs from the private media bucket.
- Restricted platform operator console with database-backed role verification, aggregate metrics, restaurant moderation, recent audit history and atomic audit logging.
- Subscription administration foundation: editable plans, controlled trials, subscription overview and event history, expiry refresh during admin overview reads, database-enforced menu/staff limits, subscription-gated publishing/storefront/orders, and a user-scoped subscription summary in each restaurant dashboard. Admins can also schedule cancellation at the end of a subscription period, and owners can see the scheduled end in their dashboard.
- Platform admin dashboard summarizes active, trialing, past-due, expired/cancelled subscription counts and active plan count. It supports manually recording subscription payments after funds are received, with a payment ledger and idempotent retry protection staged in the development source. These records are manual receipts, not an online payment gateway; do not count subscriptions or plan value as collected revenue unless a payment record exists.
- Restaurant dashboard price entry now uses the selected restaurant currency's minor-unit precision for new and edited menu items, including zero-decimal IQD and three-decimal KWD currencies. Shared `src/lib/money.js` now centralizes currency precision, safe minor-unit conversion, stored-price validation and formatting for both restaurant and platform-admin dashboards; `tests/money.test.js` covers IQD/USD/KWD precision, rounding, invalid amounts and formatting.
- Custom-domain registry with owner-only registration, plan entitlement checks, unique hostname ownership, DNS TXT verification through a restricted Edge Function, and owner dashboard instructions. Verified ownership is not yet live hosting activation; provider routing and TLS remain pending.
- Database hardening: authenticated direct reads of restaurant rows are limited to the restaurant owner and members; anonymous access remains revoked and public storefront data is delivered through the validated Edge Function. Migration `20261215280000_restrict_restaurant_reads_to_members.sql` removes the broad published-restaurant read policy for authenticated users. Enforce one immutable owner membership per restaurant; domain ownership verification is owner-only and plan-gated; anonymous clients cannot query restaurant/profile/menu tables directly because public storefront data is served through the controlled Edge Function.
- Staff permission hardening: editors can manage menus but cannot change order status; order status updates are owner/manager-only and client updates are restricted to the status column. Order lifecycle transitions are now checked in the dashboard service and enforced again by a database trigger: new → confirmed → preparing → ready → completed, with cancellation allowed before completion; stale updates must still match the previously read status. Owner-only staff directory, role changes and access removal through restricted RPCs; direct browser writes to membership rows are revoked. Seven-day single-use invitation links, confirmed-email acceptance and invitation revocation are implemented; automatic invitation email delivery remains optional future work.
- Security and architecture documentation.
- Public storefront hardening: backend error strings are no longer injected into HTML, and brand colors are revalidated before CSS use.
- Restaurant order inbox has manual refresh, a new-order count, and status changes followed by a fresh server read. Owners and managers also receive dashboard alerts while using other tabs: the inbox is checked every 15 seconds, the new-order badge updates, and temporary connectivity failures remain visible until a successful retry. This is dashboard-session polling, not push notifications while the browser is closed.
- Staff invitation hashing calls pgcrypto functions through the `extensions` schema to work with locked-down function search paths.

## Release security gate
See [RELEASE_SECURITY_CHECKLIST.md](./RELEASE_SECURITY_CHECKLIST.md) for the required image-processing, custom-domain, RLS, Edge Function, and end-to-end verification gates. These remain release prerequisites; source review alone does not mark them complete.

## Remaining milestones
1. Select/create a dedicated Supabase project and apply migrations in timestamp order, including the private restaurant media migration.
2. Configure Auth redirects, email confirmation and frontend environment variables.
3. Deploy the latest order Edge Function and apply the idempotent-order migration before enabling checkout; configure `ORDER_ALLOWED_ORIGIN` to the exact frontend origin (scheme + hostname, no path or trailing slash), plus `ORDER_RATE_LIMIT_SALT` and service secrets; test duplicate retries, key reuse with changed payloads, price tampering, unavailable items and rate limiting.
4. Apply the private-storage migration, deploy `process-restaurant-image` and `public-storefront`, configure `IMAGE_PROCESSOR_ALLOWED_ORIGIN` and `STOREFRONT_ALLOWED_ORIGIN` to their exact origins, and verify normalized image uploads, signed-image delivery and cross-tenant isolation. The order and storefront functions reject requests unless the `Origin` header exactly matches the configured value; configure `PLATFORM_ADMIN_ALLOWED_ORIGIN` and `RESTAURANT_DOMAINS_ALLOWED_ORIGIN` for their respective functions. Never use `*`.
5. Dashboard-session order alerts are implemented using a 15-second polling fallback while an owner/manager is signed in; this is not background push/email/SMS delivery. Optionally configure automatic invitation email delivery after selecting an email provider; staff invitation links can currently be copied and shared manually.
6. Apply the platform-admin migration, deploy the `platform-admin` Edge Function, bootstrap the first administrator using `docs/PLATFORM_ADMIN_SECURITY.md`, and verify unauthorized access is denied.
7. Deploy the subscription, domain-verification and storefront/order functions; apply the entitlement and domain migrations; test plan enforcement, expiry, and DNS ownership verification.
8. Select a frontend hosting provider that supports tenant custom hostnames and managed TLS; implement hostname-to-restaurant routing, domain activation/removal, and certificate lifecycle tests. At that stage, replace the current single-origin storefront/order CORS setting with a strict dynamic allowlist resolved only from verified `restaurant_domains` records; reflect only the exact verified request origin and never use `*`. Add analytics after routing is stable. Customer order payments remain cash on delivery; do not add online checkout.
9. Complete comprehensive build, security review and end-to-end tests using separate restaurant accounts. Run migration tests against a disposable Supabase project before selecting the production project.

## Release gate
Do not call accounts, publishing, orders, payments or dashboards live until connected to a dedicated backend and tested end-to-end. The GitHub Actions build is manual-only; do not run the comprehensive build until the agreed verification stage.


## Additional hardening

- - Restaurant profile and menu service inputs now validate phone/WhatsApp digit counts, description/address lengths, and HTTPS-only external logo/cover/menu image URLs before writes; browser input constraints are no longer the only validation layer.


- Guest-order requests are capped at 64 KiB and accept only the expected item fields (`menu_item_id`, `quantity`) with UUID and quantity validation. Public storefront and domain-verification request bodies are capped at 4 KiB, and platform-admin/platform-subscription action bodies at 16 KiB before JSON parsing.
- Restaurant image uploads now pass through `process-restaurant-image`; browser resizing is only a performance convenience, while the server independently validates image headers/dimensions, decodes supported formats and stores normalized WebP. Runtime verification, including the Edge Function CPU budget and direct-upload denial, remains a release prerequisite.


## Storefront template enforcement

- The current deployed schema and source now support eight selectable templates (Signature, Minimal, Vibrant, Modern, Classic, Luxury, Rustic, Fresh), each sharing the same tenant-safe menu/cart/checkout behavior. The earlier single-template enforcement migration was superseded by the later template-library migration; verify the complete migration chain on a disposable project before production.


## Custom-domain launch gate

- Custom-domain DNS ownership verification is implemented, but a verified DNS record alone does not make the domain serve the storefront. The current `STOREFRONT_ALLOWED_ORIGIN` is a single-origin setting; multi-domain storefront support remains blocked until a verified-hostname allowlist and request routing are implemented together. Do not use wildcard CORS.


## Staff capacity correction

- Staff plan-capacity correction: changing a staff member between `manager` and `editor` within the same restaurant does not consume an additional staff slot; the database capacity trigger now checks capacity only when a membership is added or moved into a different restaurant.


## Storage role alignment

- Storage role alignment: authenticated direct INSERT/UPDATE is disabled so all new uploads use the server processor; owner/manager/editor upload permissions are enforced by database-backed role checks in that function. The same migration retains role-scoped direct deletes.


## Subscription and order transaction guards

- Trial assignment uses the service-role-only RPC `platform_assign_restaurant_trial`. It serializes per restaurant and rejects any existing `trialing`, `active`, or `past_due` subscription in the database; it does not rely on the admin overview's 500-row display limit and cannot silently replace a current subscription.
- New order rows are checked by a database trigger against a current `trialing` or `active` subscription while holding the same per-restaurant advisory lock used by subscription changes. The Edge Function precheck remains an early response optimization, not the only entitlement enforcement point.
- Apply migrations `20261215250000_atomic_trial_assignment.sql` and `20261215260000_enforce_subscription_on_order_insert.sql` before enabling trial assignment or guest checkout.


## Menu category management update

- Owners and managers can now edit each category's name, description, visibility on the public storefront, and display order from the restaurant dashboard. This uses the existing tenant-scoped category update policy; no database migration is needed.
- Empty category deletion is now available through migration `20261215340000_safe_empty_category_delete.sql` and `delete_empty_menu_category`, a tenant-role-checked RPC that locks the category row and rejects deletion while any menu items remain. This prevents the schema's cascading foreign key from silently deleting dishes; the dashboard disables the action for non-empty categories and the server rechecks atomically.
- Added unit coverage for category create/update payloads, tenant-scoped update filters and the guarded delete RPC in `tests/restaurant-service.test.js`. The test suite has not been run as part of this source-only change.


## Guest checkout validation

- Guest checkout phone numbers are now validated on both the browser service and the `submit-order` Edge Function: phone characters only, with 5–20 digits; international formatting remains supported.


## Storage ownership safeguards

- Storage asset deletion now validates strict UUID targets and verifies that the stored WebP object path belongs to the exact restaurant and asset kind before clearing its database pointer or deleting the object; cross-tenant and malformed paths are refused.


## Menu image lifecycle

- Menu-item deletion now removes its tenant-owned stored image before deleting the menu row. Storage cleanup uses compare-and-swap on the existing image path to avoid deleting a concurrently replaced image; if object deletion fails, the database pointer is restored so cleanup can be retried.

## Guest order API type safety

- The `submit-order` Edge Function now rejects non-object request bodies and non-string values for slug, customer name/phone, idempotency key, address, and notes rather than coercing arrays, objects, or numbers into text. Optional address and notes may be omitted; all other required text fields must be strings. Runtime verification remains pending.

## Staff authorization verification gate

- Staff invitations and membership writes are implemented through owner-checked RPCs; invitation acceptance requires a confirmed matching email and a single-use token.
- Role changes are restricted to manager/editor, and owners cannot be demoted or removed through the staff-management RPCs.
- Before release, verify invitation expiry/revocation/reissue, concurrent acceptance, role boundaries, direct table-write denial, and concurrent staff-capacity enforcement against a disposable Supabase project. These runtime checks have not been run.

## Image upload client-side regression coverage

- Added regression tests for unsupported MIME types, MIME/signature mismatches, empty and over-5-MiB files, and forwarding a valid PNG signature to the authenticated image processor.
- These tests complement (but do not replace) the server-side decode, dimension, authorization, cleanup, and deployed-runtime checks in the release security checklist. The test suite has not been executed in this work session.

## Processed image path tenant validation

- The browser upload client now validates the returned WebP object path against the requested restaurant and asset folder before returning it to callers.
- Regression tests cover cross-restaurant paths, wrong asset folders, and malformed object filenames. These tests have been added but not executed in this work session.

## Guest checkout client-side type safety

- The browser order client now rejects non-string customer/order fields and non-number item quantities rather than coercing arbitrary values before submission.
- Regression coverage includes malformed field types and confirms rejection before network invocation. Runtime tests have not yet been executed.

## Public storefront request boundary

- The public storefront Edge Function now requires the incoming `slug` to be a string before trimming or normalization, and enforces the database slug length/format contract.
- Manual test-plan coverage records malformed request types and public tenant/subscription visibility checks. Runtime verification remains pending.

## Platform subscription admin API input boundary

- Subscription plan saves, trial assignments, and cancellation requests now validate JSON field types explicitly rather than coercing identifiers and text values.
- Each supported action rejects unexpected fields; malformed request bodies are rejected before service-role database operations.
- Manual verification of valid owner-admin flows and denied non-admin access remains pending.

## Platform admin and image upload request validation

- Platform status actions now reject malformed JSON shapes, coerced identifiers/actions, and unexpected fields before privileged status changes.
- Image processing now validates multipart field types, duplicate fields, and unknown keys before authorization and image decoding.
- Runtime tests for valid and invalid requests, role boundaries, and storage cleanup remain outstanding.

## Domain verification and public storefront input hardening

- Domain verification now rejects coerced restaurant IDs, malformed JSON shapes, and unexpected request fields before checking owner membership.
- Public storefront lookup now accepts only the documented `slug` field and rejects unexpected request properties.
- DNS ownership verification, owner authorization, publication status, and subscription checks remain server-enforced; runtime validation is still pending.

## Restaurant profile and menu input hardening

- Restaurant profile text, phone, and image URL validators now reject non-string values instead of coercing them.
- Menu category names require text; menu item prices require safe integer minor-unit numbers; optional item currency must be text.
- Added regression cases for invalid types and verified the changes are present in the repository. Full test execution and dashboard runtime checks remain pending.


## Storage client identifier boundary

- Browser storage helpers now require restaurant and menu-item identifiers to be UUID strings; they no longer coerce numbers, arrays, or objects into identifiers before upload/removal validation. Server-side membership and tenant checks remain authoritative.


## Guest order and image processor request boundaries

- Guest order endpoint now rejects undocumented top-level request properties before restaurant lookup or privileged RPC execution.
- Image processor now rejects invalid declared content-length values (non-finite or negative) in addition to enforcing the streamed request byte ceiling.
- Runtime regression checks and deployment verification remain pending.


## Subscription plan client action integrity

- The owner-side subscription client now constructs an explicit allowlisted plan payload and fixes the action to `save_plan`; caller-supplied action overrides and undocumented properties are rejected before network invocation.
- Added focused regression tests for the fixed action, rejected extra properties, and successful response handling. Test execution remains pending.


## Restaurant profile and menu input validation

- Tightened client-side restaurant profile validation for currency, locale, and brand color types; invalid values are rejected instead of being coerced or silently defaulted.
- Menu category and item helpers now validate description, visibility, status, and ordering types/ranges before database writes.
- Domain registration and staff invitation helpers reject non-string hostname/email values rather than coercing them.
- Added regression cases in `tests/restaurant-service.test.js`; execution remains pending.


## Service payload allowlist hardening

- Restaurant creation/profile and menu category/item helpers now reject malformed records and unknown fields before database writes, preventing accidental or hostile injection of tenant and privileged columns.
- Regression coverage added for null/array payloads and unexpected keys; test execution remains pending.


## Checkout and image cleanup refinements

- Guest checkout now preserves the supported `delivery_address` alias when `deliveryAddress` is omitted, avoiding silently dropping a customer's delivery location.
- The image processor now attempts best-effort cleanup of an uploaded object when the database pointer was not committed, reducing orphaned private storage files.


## Publication state validation

- Restaurant publication now requires an explicit boolean, preventing truthy values such as the string `false` from accidentally publishing a storefront.
- Regression coverage added for non-boolean values; execution remains pending.


## Image upload failure hardening

- Added best-effort cleanup for the generated WebP object when Storage returns an upload error, guarding against orphaned files after ambiguous upload failures.
- Runtime verification remains pending.


## Order update authorization hardening

- Migration `20261215360000_protect_order_updates.sql` closes a database authorization gap: authenticated users can no longer alter order ownership, customer details, item totals, currency, idempotency metadata, or other server-calculated fields through direct table updates.
- Only restaurant owners and managers may update an order, and their authenticated updates may change the status column only. The existing lifecycle trigger still validates each status transition. Service-role guest-order creation remains separate.
- Added source regression coverage in `tests/order-update-security.test.js`. This is source-level coverage only; the Node test suite and disposable-project role tests have not yet been run.


## Owner Android app boundary

- The Android owner app is a restricted WebView shell for the platform operator route only; restaurant-owner dashboard and public restaurant storefronts remain website routes and are not rendered inside the APK.
- The WebView accepts only the configured HTTPS host and `/platform-admin` route, blocks mixed content and local file/content access, and opens user-requested external HTTPS links outside the app.
- Added static regression coverage in `tests/android-admin-surface.test.js`. Android build and device validation remain pending until the production HTTPS origin and backend are configured and the owner approves a build.


## Runtime verification — 2026-12-16

- Hosted Supabase now accepts the eight supported storefront template IDs; the existing `ameer-test` restaurant remains `draft` with its existing `signature` template.
- Read-only RLS checks confirmed anonymous clients cannot directly select restaurant rows, the current owner can read their own restaurant, and a synthetic authenticated identity with no membership sees zero restaurants, memberships, categories, menu items, orders, or domains.
- The platform administrator registry contains exactly one account, `ameerapp400@gmail.com`. The six active Basic/Pro/Premium monthly/yearly plan rows match the agreed IQD prices and limits. The existing test restaurant retains its Basic seven-day trial; no restaurant, order, payment, or staff account was created for testing.
- Supabase security review confirmed exposed `SECURITY DEFINER` functions use an empty `search_path` and are not executable by `anon`. The 13 authenticated RPC warnings are intentional app operations with current-user or owner/role checks; service-role-only platform and payment RPCs remain unavailable to authenticated clients.
- Remaining pre-release checks: test tenant isolation with two real owner accounts and a disposable second restaurant; complete staff invitation and payment renewal end-to-end tests; validate custom-domain routing/TLS; enable Auth leaked-password protection in Supabase Authentication settings (this project setting is not changeable through SQL); and perform final mobile/device testing.
