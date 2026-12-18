# AMEER RESTAURANTS — verified development status (2026-12-16)

This is a source-control and CI snapshot, not a production-readiness certificate.

## Repository state checked

- Repository: `ameerapp500-star/Ameer-Restaurants`
- Development branch: `storefront-olive-refresh`
- Development head at review: `f372613ae2d79f6bbe353ab1bc15c1ddddfcf542`
- Production branch `main` at review: `60d3bc7cc57d4e485bb9a3f6969edb1ba7c31992`
- Development branch is ahead of `main`; verify the current ahead/behind count before merge.
- Pull request #1 remains open and marked draft. It has not been merged.
- The repository is public at this snapshot.
- No production merge or production deployment was performed during this review.

## CI evidence for the development head

Both latest workflow runs completed successfully:

- Push run: [49785714014](https://github.com/ameerapp500-star/Ameer-Restaurants/actions/runs/49785714014)
- Pull request run: [49785723222](https://github.com/ameerapp500-star/Ameer-Restaurants/actions/runs/49785723222)

Each run executed dependency installation, automated tests and production bundle build. Each reported 202 tests passed, zero failed, and a successful Vite production build.

This verifies the checked source snapshot only. It does not verify the currently served Vercel deployment, live browser behavior, deployed Edge Function behavior, or a real customer order.

## Supabase inspection boundary

A read-only audit snapshot recorded on 2026-12-16 reports that the connected Supabase project had all six expected Edge Functions in ACTIVE state and that the inspected application tables had RLS enabled. This is deployment/policy metadata, not an end-to-end runtime test.

Do not infer from this snapshot that every migration in the development branch has been applied to the intended production database, that the final production origin and all Edge Function secrets are correct, or that the image and custom-domain flows are production-ready. Verify the selected project, migration history, function configuration, Auth redirects, and exact origins before launch. Do not reapply migrations blindly to a live project.

## Subscription and manual-payment checks

The repository implementation records manual subscription payments through a service-role-only database RPC. The RPC verifies the platform-admin actor, requires the payment amount and currency to match the selected plan, serializes renewal with a restaurant-scoped advisory lock and row lock, advances the period from the later of the current end or current time, reactivates the subscription, clears scheduled cancellation, and writes payment and audit-event records.

The platform operator must still verify the workflow against a disposable Supabase project and then through approved live test accounts before accepting real payments. Confirm:
- payment rejected when amount or currency differs from the selected plan;
- payment rejected for an unsupported subscription state;
- valid payment on an unexpired subscription extends from its existing period end;
- valid payment on an expired subscription starts a new period from the current time;
- payment record and audit event are created exactly once;
- scheduled cancellation is cleared after successful renewal;
- expired/cancelled restaurant access and order acceptance behave as intended.

## Remaining launch blockers

- Reconcile and verify the exact migration history on the intended Supabase project; never apply migrations to production without explicit owner approval.
- Verify exact Vercel production/preview origins and Edge Function CORS configuration.
- Test signup, email confirmation, password recovery, staff invitation and account switching with real test accounts.
- Run tenant-isolation tests with separate owner, manager, editor, unrelated user, anonymous and service-role contexts.
- Run real storefront → order database → dashboard → WhatsApp handoff tests, including retry, duplicate submission and offline recovery.
- Verify manual subscription payment, renewal, expiry and cancellation against a disposable project, then approved test accounts.
- Verify image upload processing and cleanup with real image fixtures.
- Complete the custom-domain routing/TLS decision and hostname-isolation tests; DNS TXT verification alone is insufficient.
- Review deployed response headers, backup/restore procedure, email deliverability, monitoring and support process.
- Verify Android owner APK only after the exact approved production origin is configured; APK build/install is a separate explicit approval.
- Resolve dependency reproducibility before release: a committed `package-lock.json` is present and CI uses `npm ci` with a high/critical vulnerability audit.
- Review GitHub branch protection and required checks. The development branch protection endpoint reported protection disabled at this snapshot.

## Release rule

Keep all ongoing work on `storefront-olive-refresh`. Do not merge to `main`, deploy production, apply production migrations, or build/release the owner APK without explicit approval from the owner.


## Latest development update — 2026-12-16

- Development head at the previous review snapshot: `f372613ae2d79f6bbe353ab1bc15c1ddddfcf542`.
- Manual subscription payment now requires a client-generated UUID idempotency key. The database serializes retries, stores a unique key, returns the original payment for an exact retry, and rejects reuse of that key with changed subscription, amount, currency, method, reference, notes, or actor.
- The previous payment RPC signature is revoked for all roles, including service_role, so callers must use the new idempotent signature.
- Added regression coverage for changed-payload retries. Current CI result: 202/202 tests pass and Vite build succeeds in both Push and Pull Request workflows.
- Latest Push run: [49785714014](https://github.com/ameerapp500-star/Ameer-Restaurants/actions/runs/49785714014). Latest PR run: [49785723222](https://github.com/ameerapp500-star/Ameer-Restaurants/actions/runs/49785723222).
- The idempotent payment migration remains unapplied to the connected hosted database. Do not apply it or deploy the matching Edge Function without explicit owner approval.
- The latest Vercel status check on the reviewed commit reports success. This check alone does not prove live browser behavior or a full customer workflow; verify the exact preview URL manually.
- A committed npm lockfile is present and CI uses `npm ci`; continue deliberate dependency refreshes with the matching lockfile.
- The development branch remains separate from `main`; PR #1 is still open and draft. No production merge, deploy, or live database change was performed.


## Verified follow-up review — 2026-12-16

- Reviewed development commit: `8ddb0b3511a5588ee3c8939c047e6feed34a5629`.
- Push workflow run `49792935766` and pull-request workflow run `49792944266` completed successfully; the push job reports zero dependency vulnerabilities, 202/202 tests passing, and a successful production bundle build.
- Vercel status check for the reviewed commit reports success; this is not a substitute for a manual browser and end-to-end order test.
- Live migration history confirms `restrict_public_membership_helpers` and `index_uncovered_foreign_keys` are already applied under earlier recorded versions. The idempotent subscription-payment migration remains unapplied.
- Read-only policy inspection confirms the expected public/member visibility and editor write policies on `menu_categories` and `menu_items`; the reviewed foreign-key indexes are present.
- No live SQL migration, Edge Function deployment, production merge, or restaurant publication was performed.
- The project remains public; transfer to a new account and make private later as planned by the owner.


## Live deployment parity and service review — 2026-12-16

- Read-only inspection found all six hosted Edge Functions ACTIVE: `process-restaurant-image` v5, `platform-subscriptions` v6, `submit-order` v8, `platform-admin` v5, `public-storefront` v8, and `restaurant-domains` v5.
- Hosted source exactly matches the development branch for `process-restaurant-image`, `platform-admin`, `public-storefront`, and `restaurant-domains`.
- Hosted `platform-subscriptions` v6 does not match the development branch and does not contain the new payment `idempotency_key` contract. The branch UI/client and SQL migration expect that contract; payment recording must remain unavailable until the migration and matching Edge Function are deployed together with owner approval.
- Hosted `submit-order` v8 differs from branch by a small configuration-error fallback correction; both contain the order idempotency, preview, and server-side pricing protections. Deploy parity remains to be reviewed before release.
- Live migration history currently ends with `enable_storefront_template_library` (version `20261216102426`). The idempotent subscription-payment migration is still absent. The two membership-helper/index changes are already present under earlier applied migration versions.
- Read-only code review covered image upload authorization and compare-and-swap pointer replacement, owner-only custom-domain verification, draft preview membership checks, subscription entitlement checks, server-side order validation/idempotency/rate limits, and platform-admin authorization.
- GitHub Actions push run `49793398774` for commit `01f44dc175662ce655c8fb6e10e52b431411aba6` completed successfully: `npm audit` found 0 vulnerabilities, 202/202 tests passed, and production build succeeded.
- Vercel status for that commit is `failure` with target indicating `build-rate-limit`; this is an account/build quota restriction, not a GitHub CI failure. No new preview deployment is confirmed.
- No hosted Edge Function was deployed and no database migration was applied during this review.


## Re-verified live snapshot — 2026-12-16 (latest handoff)

- Confirmed the exact development branch head is `d2bc2d7f4eedc748904123ba30e4eb3f147ee96b`; comparing this SHA with `storefront-olive-refresh` returns identical (0 ahead / 0 behind).
- Confirmed `main` remains the common base at `60d3bc7cc57d4e485bb9a3f6969edb1ba7c31992`; development is ahead by 177 commits and 0 behind.
- PR #1 is still open, unmerged, and Draft; base `main`, head `storefront-olive-refresh`, head SHA matches the verified development head.
- Push workflow run [49793740814](https://github.com/ameerapp500-star/Ameer-Restaurants/actions/runs/49793740814) and PR workflow run [49793751930](https://github.com/ameerapp500-star/Ameer-Restaurants/actions/runs/49793751930) both completed successfully. The verify job completed dependency installation, high/critical npm audit, automated tests, and Vite production build. This run metadata does not expose the exact test count.
- The Vercel status context on the exact development head is `failure`, with target URL indicating `build-rate-limit`. Treat this as a hosting quota blocker; no successful current preview deployment is confirmed.
- Supabase project `pmfjecfmmhdoqkrfchng` is `ACTIVE_HEALTHY`. All six expected Edge Functions are ACTIVE at the previously recorded versions: image v5, subscriptions v6, submit-order v8, platform-admin v5, public-storefront v8, domains v5.
- Live migration history ends at `20261216102426_enable_storefront_template_library`; `20261216150000_idempotent_subscription_payment_recording` is not applied. Live `private.subscription_payments` has no `idempotency_key` column. Existing payment rows: 0. Do not accept manual subscription payments until the matching migration and Edge Function are deployed together under explicit owner approval.
- Read-only live counts: 1 restaurant, 9 orders, 1 subscription, 0 subscription payment records, and 0 staff invitations. The only restaurant `ameer-test` remains `draft` (not published), with template `fresh`. Do not delete or modify its data.
- RLS is enabled on every table in the exposed `public` schema. The private staff-invitation and order-rate-limit tables do not have RLS, but they are in the non-exposed `private` schema; their grants and all call paths still require separate review. Private payment/subscription tables have RLS enabled.
- Supabase security checks report the leaked-password protection warning (deferred until budget permits) and 13 authenticated-executable SECURITY DEFINER functions. The live privilege matrix shows no anonymous execution on those functions; reviewed staff/domain/order/admin functions enforce their own actor/role checks, while several privileged platform RPCs are service-role-only. Do not blindly revoke authenticated execution because RLS policies depend on the membership helper functions. Continue function-by-function review and keep the advisor finding visible until resolved or documented.
- The earlier statement that Vercel status was successful applies only to an older commit and is superseded by the current build-rate-limit failure above.
- No live SQL, migration, Edge Function, Vercel deployment, restaurant publication, merge, or data mutation was performed in this review.


## Cross-feature release regression batch — 2026-12-16

- Added `tests/release-hardening-regressions.test.js` with regression coverage across tenant-scoped storefront reads and preview authorization, strict order request parsing and server-side pricing/idempotency, image role/signature/dimension validation and compare-and-swap cleanup, owner-only custom-domain DNS verification, platform-admin gating, subscription payment idempotency and exact plan-price enforcement, safe empty-category deletion, the eight template identifiers, order notification diffs, and client payment-key reuse/rotation.
- Updated `docs/RELEASE_SECURITY_CHECKLIST.md` to distinguish source-level regression coverage from required live/disposable-database and browser runtime tests.
- Pull-request workflow run [49808566275](https://github.com/ameerapp500-star/Ameer-Restaurants/actions/runs/49808566275) completed successfully for commit `a2de778d9bbb126560336245e0167041843b2c2a`: npm audit found 0 vulnerabilities; 217/217 Node tests passed; Vite production build succeeded.
- This batch added regression tests and documentation only; no runtime behavior, live database, Edge Function, Vercel deployment, production branch, or restaurant data was changed.
- The live subscription-payment migration and matching Edge Function remain intentionally undeployed; custom-domain hosting/TLS routing and all live role-matrix/browser tests remain release gates.


## Latest development verification — 2026-12-16

- Current branch head at this verification: `e3b1a7b363a19f7079ebf97f40817c456d5f84f1`; development is 184 commits ahead of `main`, 0 behind. PR #1 remains open, Draft, and unmerged.
- Added `tests/menu-image-template-lifecycle.test.js` (7 checks) for safe category removal/reassignment, tenant-scoped category deletion, image cleanup compare-and-swap/restore, and template/cart data separation.
- GitHub Actions push run [49809527904](https://github.com/ameerapp500-star/Ameer-Restaurants/actions/runs/49809527904) and PR run [49809536378](https://github.com/ameerapp500-star/Ameer-Restaurants/actions/runs/49809536378) both completed successfully: 224/224 tests passed, npm audit found 0 vulnerabilities, and Vite production build succeeded.
- The Vercel status check for this head is still `failure` with the target indicating `build-rate-limit`; no working preview URL has been verified from this check.
- Fresh read-only Supabase verification: project ACTIVE_HEALTHY; all six Edge Functions ACTIVE at image v5, subscriptions v6, submit-order v8, platform-admin v5, public-storefront v8, domains v5. Counts remain 1 restaurant, 9 orders, 1 subscription, 0 payment records, 0 staff invitations. `ameer-test` remains draft with template `fresh`. Live `private.subscription_payments.idempotency_key` is still absent; the corresponding migration remains unapplied.
- No production SQL, migration, Edge Function deployment, Vercel production deployment, data mutation, PR merge, or change to `main` was performed.


## Vercel preview clarification — 2026-12-16

- Vercel's PR bot reported a READY preview deployment at [BVbUVgv8fNWvXVzjxc8mBxz8gRaw](https://vercel.com/ameer-restaurants/ameer-restaurants/BVbUVgv8fNWvXVzjxc8mBxz8gRaw) with preview URL [ameer-restaurants-git-storefront-olive-07fdf8-ameer-restaurants.vercel.app](https://ameer-restaurants-git-storefront-olive-07fdf8-ameer-restaurants.vercel.app). This was the last explicitly reported Ready deployment in the PR comments.
- Commits after `067778e2db9ebb7f566e78b3539a119c80aaf045` through the current `0864588c3a9c3a22311a3630f9939d40c1509281` change only tests and documentation; compare confirms no application source or runtime file changed after that Ready preview.
- Later Vercel checks for newer commits report the 24-hour Hobby/free deployment quota error (`api-deployments-free-per-day` / `build-rate-limit`). Therefore the Ready preview is a valid preview of the same application source, but it is not a fresh deployment of the newest docs/test-only commit. Browser/HTTP smoke testing of the preview is still outstanding; the web inspection service could not fetch the Vercel host.



## Order polling resilience fix — 2026-12-16

- Runtime fix in `src/lib/dashboard-ui.js`: background order polling now shows a persistent offline/error status while the orders tab is open, retries automatically, clears the offline state on the first successful response, and announces recovery even when no order data changed. Stale polling failures are ignored after a newer refresh or restaurant selection.
- Added 3 regression checks in `tests/dashboard-live-order-refresh.test.js` for persistent offline errors, successful recovery, and stale-request protection.
- Current head: `802b251d98c034522d60346b90e5f4dfefe9de51`. Push run [49810246445](https://github.com/ameerapp500-star/Ameer-Restaurants/actions/runs/49810246445) and PR run [49810259831](https://github.com/ameerapp500-star/Ameer-Restaurants/actions/runs/49810259831) both passed: 227/227 tests, 0 high/critical npm vulnerabilities, Vite production build successful.
- Development branch is 189 commits ahead of `main`, 0 behind. PR #1 remains open, Draft=true, merged=false.
- Vercel check remains failure due `build-rate-limit`; no new deployment or browser verification is claimed.
- Supabase, production data, Edge Functions, and `main` were not changed.


## Staff and custom-domain release-contract batch — 2026-12-16

- Added `tests/staff-permissions-contract.test.js`: owner-only invitations, manager/editor role limits, normalized email, hashed single-use tokens, seven-day expiry, confirmed-email matching, invitation row locking, owner-only membership changes, and protection of the original owner.
- Added `tests/custom-domain-lifecycle-contract.test.js`: owner-only and plan-gated registration, unique normalized hostnames, token rotation on hostname change, service-role-only verification finalization, authenticated DNS TXT verification, and UI wording that distinguishes proof of ownership from actual hosting/TLS activation.
- The code and UI already enforce those boundaries; this batch adds explicit regression coverage. It does not claim custom-domain hosting is implemented.
- Latest code head at this verification: `bd2f1a1f5a524f6b3266f238c85d1f7b62f95364`.
- CI push run [49811097395](https://github.com/ameerapp500-star/Ameer-Restaurants/actions/runs/49811097395) and PR run [49811106670](https://github.com/ameerapp500-star/Ameer-Restaurants/actions/runs/49811106670) passed: 235/235 tests, zero high/critical npm audit findings, production bundle built successfully.
- The previous order-polling fix remains included: persistent offline status, automatic retry/recovery messaging, and stale-request protection.
- No runtime schema, live Supabase data, Edge Function deployment, Vercel production deployment, or `main` changes were made.
- Remaining external release gates: Vercel build quota/provider suitability; apply and verify pending migrations only with explicit approval; deploy and verify Edge Functions; separate-account role-isolation and real image/domain flows; implement frontend custom-hostname routing and TLS before advertising custom domains as live.


## Hosting blocker mitigation — 2026-12-16

- Prepared a Cloudflare Pages fallback for this Vite SPA: `public/_redirects` serves direct SPA routes; `public/_headers` adds baseline browser security headers and safe HTML/asset cache policy.
- Added `docs/CLOUDFLARE_PAGES_DEPLOYMENT.md` with exact Vite build settings, preview-only environment variable setup, `main` production-branch protection, and the boundary between frontend hosting and Supabase backend activation.
- Updated `docs/VERCEL_DEPLOYMENT.md`: Vercel Hobby is development-preview-only, not approved for commercial production hosting. Updated `docs/PRODUCTION_RELEASE_GATE.md` with a commercial hosting approval gate.
- Added `tests/cloudflare-hosting-fallback.test.js`; latest CI push run [49812704609](https://github.com/ameerapp500-star/Ameer-Restaurants/actions/runs/49812704609) passed 239/239 tests, npm audit reported zero high/critical vulnerabilities, and the Vite production build succeeded.
- Current application commit: `ae7e14315f135c78b6fea0dcdb1ceec25057b146`. Vercel still reports `build-rate-limit`. Cloudflare is prepared in source but not connected or deployed; no account authorization or Cloudflare credentials are available in this repository workflow.
- Branch `storefront-olive-refresh` is 201 commits ahead of `main`, zero behind. PR #1 remains open and Draft. No merge, production DNS change, production deploy, Supabase migration, Edge Function deployment, or live-data write was performed.
- Remaining external gates: owner connects GitHub to Cloudflare and creates a development preview; approve/apply pending Supabase migrations; deploy and request-test Edge Functions; perform real multi-account, image, order, DNS/TLS and mobile browser tests. Do not mark the platform production-ready until these gates pass.


## Restaurant owner eligibility workflow (development branch)

Implemented source changes for restaurant business applications, pending/approved/rejected states, platform-admin review, one-time approval consumption during tenant creation, and database enforcement that blocks direct authenticated restaurant inserts. The applicant form accepts physical business details and optional HTTPS evidence; an online page is not mandatory, so an administrator must manually verify businesses without an online presence. Added regression contract tests. Source changes are on `storefront-olive-refresh`; migration `20261216180000_restaurant_owner_application_gate.sql` and the matching Edge Function are not activated in live Supabase. Do not announce the workflow as live until the migration is applied and the Edge Function is deployed and tested.


## Latest verification — 2026-12-16 (Cloudflare Pages and live security review)

- Development branch head reviewed: `8adfc04fd458cefbfa9e9e2a967af97060dc86e8`. The latest user-facing signup copy change is present in `src/lib/dashboard-ui.js`.
- GitHub Actions push run `49856650244` completed successfully. Its `verify` job completed locked dependency installation, high/critical dependency audit, automated tests, and Vite production build. The run metadata confirms success; it does not prove a Cloudflare Pages deployment or live browser workflow.
- PR #1 remains open, unmerged, and Draft. No merge to `main` was performed.
- Supabase project `pmfjecfmmhdoqkrfchng` reports `ACTIVE_HEALTHY`. All six expected Edge Functions are ACTIVE: `platform-admin` v6, `platform-subscriptions` v7, `process-restaurant-image` v5, `public-storefront` v8, `restaurant-domains` v5, and `submit-order` v8.
- Read-only live data counts: 1 restaurant, 9 orders, 0 restaurant applications, 1 platform-admin record, 1 draft restaurant, and 0 published restaurants. The existing restaurant remains Draft. No rows were inserted, updated, or deleted.
- RLS is enabled on the inspected public tenant tables: restaurants, restaurant_applications, orders, menu_categories, menu_items, and restaurant_members.
- Current Supabase security advisor results: leaked-password protection is disabled (1 warning); 15 SECURITY DEFINER functions are executable by authenticated users (1 warning group); five RLS-enabled tables in the non-exposed `private` schema have no policies (informational).
- A direct privilege audit found no anonymous EXECUTE grants on the reviewed SECURITY DEFINER functions and an empty `search_path` on each. The authenticated-callable functions are intended owner/member RPCs or membership helpers used by RLS and validate the caller/role in their bodies. Platform mutation, subscription mutation, order submission, and domain-verification RPCs remain non-callable by authenticated users. Do not blindly revoke these grants; keep function-by-function authorization review in the release gate.
- Leaked-password protection is a hosted Auth setting, not a repository migration. It remains a documented hardening item; do not upgrade the project or incur a paid charge before the owner's revenue/budget approval.
- Edge Function CORS configuration must be verified against the final Cloudflare Pages origin. Source inspection shows these exact origin variables are required: `PLATFORM_ADMIN_ALLOWED_ORIGIN` (shared by platform-admin and platform-subscriptions), `STOREFRONT_ALLOWED_ORIGIN`, `ORDER_ALLOWED_ORIGIN`, `IMAGE_PROCESSOR_ALLOWED_ORIGIN`, and `RESTAURANT_DOMAINS_ALLOWED_ORIGIN`; `ORDER_RATE_LIMIT_SALT` is also required by order submission. Several functions accept only the exact configured origin. The current hashed preview hostname is not a durable production origin. Do not assume these secret values are present or correct; the connected tools cannot read secret values. Configure them only after selecting the stable Pages hostname and with owner approval.
- Cloudflare Pages build settings must contain only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; never expose service-role or secret keys to the browser. Verify both Preview and Production scopes as appropriate.
- Supabase Auth Site URL and redirect allowlist must include the final HTTPS Pages origin and the dashboard confirmation/recovery routes. Hosted email delivery still needs a real end-to-end test; GitHub CI cannot validate SMTP delivery.
- Category cards, category edit/reorder/visibility/delete-with-item-reassignment controls, and their UI regression tests are present in the development source. The current CI success includes the test suite, but no live menu mutation was performed.
- No Supabase migration, Edge Function deployment, Auth setting change, secret change, Cloudflare production promotion, restaurant publication, production merge, or live-data mutation was performed in this review.
- Release status: development CI is green; production release is still blocked on final-origin/CORS/Auth verification, real browser and order-flow tests, email-delivery verification, and the remaining gates in `docs/PRODUCTION_RELEASE_GATE.md` and `docs/RELEASE_SECURITY_CHECKLIST.md`.
