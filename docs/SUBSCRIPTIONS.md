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
- The current migration provides the data foundation only; it does not process payments, issue invoices, renew subscriptions automatically, or enforce feature quotas in the restaurant UI.

## Next implementation steps
1. Add an Edge Function for platform-admin plan CRUD and subscription assignment; validate the caller's bearer token and database-backed platform-admin role.
2. Add a verified payment webhook after the owner chooses a provider and commercial terms.
3. Add server-side entitlement checks for menu item, staff, and custom-domain limits.
4. Add a public pricing page that displays only active plans.
5. Add subscription list and event history to the platform admin console.
6. Test cancellation, failed payment, expiry, plan changes, and concurrent subscription updates against a dedicated Supabase project.

Apply this migration only after the dedicated Ameer Restaurants Supabase project is selected and the preceding migrations have been applied in order.
