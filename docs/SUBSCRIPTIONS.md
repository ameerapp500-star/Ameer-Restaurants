# Subscription foundation

## Scope
- Platform-managed plan catalog in `public.subscription_plans`.
- Private restaurant subscription records and immutable event history in the `private` schema.
- One current subscription (trialing, active, or past_due) per restaurant.
- Service-role-only administrative assignment and overview RPCs.
- Active plan metadata is readable by anonymous and signed-in visitors so the public pricing page can be built.

## Commercial safety
- No plan prices, currency, trial length, or payment provider are assumed or seeded.
- Prices are stored as integer minor units (for example, fils/cents) with an explicit ISO currency code.
- Do not activate a paid subscription because a browser says payment succeeded. A trusted payment-provider webhook must verify the transaction server-side before the Edge Function calls `platform_set_restaurant_subscription`.
- No payment processing, invoicing, or automatic paid renewal is implemented. Database triggers enforce configured menu/staff limits, and server endpoints gate publishing, storefront access, and order submission. A trusted payment provider and webhook remain future work.

## Implemented in repository
- `supabase/functions/platform-subscriptions/index.ts` validates the bearer token, checks the database-backed platform-admin role, and exposes plan listing/creation and trial assignment.
- `src/lib/subscription-service.js` calls the admin subscription endpoint.
- The platform admin console includes a plan creation form, plan listing, current subscription overview, controlled trial assignment (1–90 days), and the latest 100 subscription audit events.
- Trial assignment is the only subscription status currently assignable from the admin UI. A browser request cannot mark a paid subscription as active.
- `20261215060000_subscription_concurrency.sql` serializes changes per restaurant to avoid concurrent creation races and clears a scheduled cancellation when a new billing period is assigned.
- `20261215080000_enforce_restaurant_entitlements.sql` enforces menu and staff limits in database triggers, checks existing usage before assigning a plan, requires an active/trial subscription before publishing, and provides a service-role-only subscription validity check.
- `20261215100000_owner_subscription_status.sql` exposes only the signed-in user's restaurant subscription summary through an authenticated RPC; restaurant dashboards never query the private subscription tables directly.
- `20261215110000_subscription_cancellation.sql` adds an admin-only operation to schedule cancellation at the end of the current period. Access remains until the period expires; the action is audited and does not mark a subscription paid or cancel it immediately.
- `20261215120000_owner_cancellation_visibility.sql` adds the scheduled-cancellation flag to the owner-scoped subscription summary so the restaurant owner can see the pending end date.
- `20261215130000_restaurant_custom_domains.sql` adds an owner-only domain registry, validates unique hostnames, and permits registration only when the current trial/active plan includes custom domains.
- `20261215140000_owner_domain_entitlement.sql` exposes the custom-domain plan flag to the signed-in owner's dashboard summary.
- The platform subscription dashboard exposes this scheduled-cancellation action only for current subscriptions.
- Platform administrators can edit existing plans in the dashboard; the restaurant dashboard displays the current plan/status and period end for each selected restaurant.
- `public-storefront` and `submit-order` verify that the restaurant still has a current subscription, so an expired plan stops public browsing and new orders.

## Additional transaction safeguards

- `20261215250000_atomic_trial_assignment.sql` adds a dedicated service-role-only trial RPC. It locks per restaurant, marks already-ended periods expired with an audit event, and refuses to overwrite any still-current trial, active, or past-due subscription. The Edge Function no longer relies on the 500-row overview response to decide whether a trial can be assigned.
- `20261215260000_enforce_subscription_on_order_insert.sql` adds a database trigger that rechecks current subscription entitlement inside the order transaction, using the same per-restaurant advisory lock as subscription changes. This supplements the Edge Function precheck.
- `20261215370000_limit_subscription_guard_to_new_orders.sql` keeps that entitlement check on INSERT only. Owners and managers can continue updating the status of already accepted orders after a subscription expires; tenant authorization and status-only update protection remain enforced.

## Additional transaction safeguards

- `20261215270000_guard_plan_limit_reductions.sql` prevents an administrator from lowering a plan's menu or staff cap below the current usage of restaurants with a non-expired trial/active subscription. It serializes the capacity check with the same per-restaurant advisory lock used by menu and staff changes; the plan update is rejected rather than silently leaving current tenants above their entitlement. The same migration locks the plan row during subscription assignment, preventing a concurrent assignment from using stale limits or a newly deactivated plan. It also rejects creating, moving, or reactivating a trial/active subscription on an inactive plan while allowing an already-current subscription to finish its existing period.

## Still pending
1. Deploy the `platform-subscriptions` Edge Function and configure `PLATFORM_ADMIN_ALLOWED_ORIGIN`.
2. Apply all migrations in order to a dedicated Ameer Restaurants Supabase project.
3. Add a verified payment webhook only after the owner chooses a provider and commercial terms.
4. Finish custom-domain hosting-provider routing and TLS activation; extend entitlement checks to any future custom-domain activation and other metered resources.
5. Add a public pricing page that displays only active plans.
6. Test cancellation, failed payment, expiry, plan changes, and concurrency against the dedicated project.

Apply this migration only after the dedicated Ameer Restaurants Supabase project is selected and the preceding migrations have been applied in order.
