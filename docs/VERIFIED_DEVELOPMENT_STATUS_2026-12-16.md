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

Each run executed dependency installation, automated tests and production bundle build. Each reported 187 tests passed, zero failed, and a successful Vite production build.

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
- Resolve dependency reproducibility before release: repository currently has no npm lockfile while dependencies use version ranges. Pin reviewed versions, commit a lockfile, and use `npm ci` in CI.
- Review GitHub branch protection and required checks. The development branch protection endpoint reported protection disabled at this snapshot.

## Release rule

Keep all ongoing work on `storefront-olive-refresh`. Do not merge to `main`, deploy production, apply production migrations, or build/release the owner APK without explicit approval from the owner.


## Latest development update — 2026-12-16

- Development head: `f372613ae2d79f6bbe353ab1bc15c1ddddfcf542`.
- Manual subscription payment now requires a client-generated UUID idempotency key. The database serializes retries, stores a unique key, returns the original payment for an exact retry, and rejects reuse of that key with changed subscription, amount, currency, method, reference, notes, or actor.
- The previous payment RPC signature is revoked for all roles, including service_role, so callers must use the new idempotent signature.
- Added regression coverage for changed-payload retries. Current CI result: 187/187 tests pass and Vite build succeeds in both Push and Pull Request workflows.
- Latest Push run: [49785714014](https://github.com/ameerapp500-star/Ameer-Restaurants/actions/runs/49785714014). Latest PR run: [49785723222](https://github.com/ameerapp500-star/Ameer-Restaurants/actions/runs/49785723222).
- The new idempotency migration remains unapplied to the connected hosted database. Apply only after migration-chain review and explicit production approval; never assume CI applies database migrations.
- Vercel's check is currently blocked by the account's build-rate limit. A successful GitHub build does not imply a Vercel preview deployment exists.
- There is no committed npm lockfile at this snapshot. Dependency pinning and a committed lockfile remain required before switching CI from `npm install` to `npm ci`.
- The development branch remains separate from `main`; PR #1 is still open and draft. No production merge, deploy, or live database change was performed.
