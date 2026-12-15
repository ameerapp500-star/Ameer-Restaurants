# Security source audit — 2026-12-15

## Scope

This is a source review of the repository at commit
`66115e1cc26971c120820ff26a67a44d6788db21`. It is not a penetration test,
a live Supabase assessment, or proof that migrations have been applied.

Reviewed areas include the multi-tenant schema and RLS policies, subscription
entitlement and capacity triggers, order submission, staff invitations and
membership RPCs, private Storage policies, public storefront, image processing,
custom-domain verification, and platform administration/subscription Edge
Functions.

## Controls observed in source

- Restaurant ownership is bootstrapped from the authenticated creator and
  protected from reassignment; the owner membership is protected and uniquely
  constrained.
- Staff membership writes are revoked from direct authenticated table access
  and routed through owner-checked RPCs. Invitation tokens are stored as
  digests, expire, are single-use, and acceptance checks the confirmed account
  email.
- Public storefront data is served through a dedicated Edge Function after
  checking publication and current subscription status. Direct anonymous
  table reads are revoked in the later migrations.
- Guest orders are submitted through the current eight-argument, service-role-only
  RPC. It recalculates prices from database rows, validates item ownership and
  availability, applies rate limiting, and uses idempotency keys with request
  fingerprints. The idempotency migration explicitly drops the legacy six-argument
  overload, avoiding an accidentally callable older submission path.
- Restaurant media is stored in a private bucket. The image processor verifies
  the caller token and tenant membership, bounds request size and dimensions,
  decodes and re-encodes image data, and updates the active path with a
  compare-and-swap check.
- Platform administration and subscription endpoints validate the bearer token
  and platform-admin membership before using the service role.
- Public storefront and guest-order endpoints require an exact configured Origin;
  guest-order input is bounded and validated before server-side price calculation.
  Origin checks are a browser boundary, not a substitute for server-side validation.
- Sensitive SQL functions reviewed use a fixed empty search_path and explicit
  execution grants where appropriate.
- Platform-admin Edge Functions verify the bearer token with Auth, check the caller's
  own platform-admin membership through the anon-key client, and only then create
  a separate service-role client. The privileged status RPC accepts an actor UUID,
  so its safety depends on remaining service-role-only and on every caller deriving
  that UUID from the verified token rather than request data.
- Staff invitation acceptance re-reads and locks the invitation after acquiring
  a restaurant/email advisory lock, checks expiry, revocation, single-use state,
  and confirmed account email, then inserts membership and marks the invitation
  accepted in one database transaction.
- Storage writes are removed from direct browser access in later migrations;
  image writes are routed through the image processor. The processor checks tenant
  membership and uses compare-and-swap when updating the active image path.

## Important release blockers / checks still required

1. **Migration execution and PostgreSQL behavior:** The subscription/order
   advisory-lock protocol and trigger behavior must be exercised against a
   disposable PostgreSQL/Supabase environment, including concurrent order
   insertion, cancellation/expiry, trial assignment, plan-limit edits, and
   staff/menu capacity races.
2. **RLS verification:** Run positive and negative tests with anon, unrelated
   authenticated users, owner, manager, and editor accounts. Confirm cross-
   restaurant reads/writes fail and each role's intended operations succeed.
3. **Supabase project configuration:** Confirm the intended project, deployed
   migration history, Edge Function deployment/configuration, JWT verification,
   secrets, Auth Site URL/redirect allow-list, email templates, SMTP, and
   Storage bucket state. Repository source cannot prove live settings.
4. **Dependency reproducibility:** `package.json` uses caret ranges for Vite
   and `@supabase/supabase-js`, while no `package-lock.json` was present in the
   reviewed repository tree. The website workflow currently uses `npm install`,
   so dependency resolution is not locked between builds. Pin direct versions,
   generate and review a lock file, then change CI installation to `npm ci` and
   run dependency advisories.
5. **Edge Function runtime tests:** Test configured and missing Origin values,
   unauthenticated and expired sessions, malformed/oversized bodies, DNS
   verification failures, invalid image payloads, and service-role failures.
6. **Owner APK input validation:** The manual APK workflow now rejects non-HTTPS
   URLs, credentials, paths, query strings, and fragments; it passes only the
   normalized origin to Gradle. This is a source-level workflow safeguard, not
   proof that the APK has been built or that the destination is production-ready.
7. **Unit test coverage:** Added Node's built-in test runner with focused tests
   for restaurant slug/route handling, guest-order client validation (including
strict UUID checks and malformed cart-entry rejection), and authentication flows. The
   manual website build workflow now runs `npm test` before `npm run build`.
   These tests have been committed but were not executed in this review.
8. **Production build and browser tests:** Run only after approval; validate
   restaurant onboarding, dashboard role boundaries, storefront, ordering,
   staff invitations, subscription management, image uploads, and domain flow.

## Current status

- Source review: performed for the areas listed above at the repository HEAD recorded in Scope, including a follow-up review of platform-admin, staff-invitation, Storage, and Edge Function authorization paths.
- Owner APK workflow: HTTPS-origin input validation added; workflow not run.
- Unit tests: three test files added and wired to `npm test`; not executed.
- Guest-order client helper now rejects null, primitive, and array cart entries
  with the normal validation error instead of throwing a property-access error.
- The audit scope now points to the source commit actually reviewed in this pass.
- Repository documentation: updated to include the atomic order-entitlement
  concurrency regression gate.
- Live Supabase project for Ameer Restaurants: not identified in the connected
  project list during this review; no live database was inspected.
- Migrations applied: no.
- GitHub Actions/build triggered: no.
- Edge Functions deployed: no.
- Runtime, RLS, concurrency, and production tests: not run.

Do not mark the release ready until the blockers above have evidence attached
to the release checklist.
