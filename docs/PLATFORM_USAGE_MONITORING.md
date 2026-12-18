# Platform usage monitoring — implementation plan

This document defines the metrics required for the Ameer Restaurants platform control panel. It is a specification, not a claim that these metrics are currently collected or displayed.

## Required dashboard metrics
- Database storage used and configured project quota.
- Private image/storage bytes used and object count.
- Egress/bandwidth used for the current billing period.
- Active, trialing, past-due, expired and suspended restaurant counts.
- Orders created in the current day, week and billing period.
- Per-restaurant menu item and staff usage compared with plan limits.
- Latest successful metric collection time and a clear unavailable/stale state.

## Data-source boundaries
- Read database and Storage object usage from supported Supabase metadata/statistics sources.
- Read project-level egress and quota only from an authorized provider metrics API or dashboard export. Do not estimate provider egress from order counts or image counts.
- Store periodic snapshots with collection timestamps. Do not expose service-role keys to the browser.
- If a provider metric is unavailable on the current plan, show “غير متاح من مزود الخدمة” rather than a fabricated number.

## Safety and retention
- Collection must be read-only against tenant business data.
- Restrict platform-wide metrics to the verified platform administrator.
- Retain daily snapshots for trend reporting and avoid storing customer names, phone numbers or delivery addresses in metrics.
- Alert on configured thresholds before the provider quota is exhausted.

## Release gates
1. Confirm the exact provider endpoints and permissions available on the active plan.
2. Add a server-side collector using narrowly scoped secrets.
3. Add an admin-only metrics endpoint and UI.
4. Test unavailable, stale, zero and quota-exceeded responses.
5. Verify that no tenant owner can read platform-wide metrics.


## Implemented read-only snapshot
The platform admin Edge Function requests a service-role-only SQL aggregate for database bytes, public table bytes, and object count/bytes in the private restaurant-assets bucket. The aggregate returns no restaurant names, customer details, or per-tenant business rows. The browser never receives the service-role key.

The admin page labels provider egress/bandwidth, CPU/Edge compute, and plan quotas as unavailable until an authorized provider metrics API is configured. No inferred usage or hard-coded quota is displayed. Threshold alerts (70%, 85%, 95%) remain inactive for any metric without a verified quota; they can be enabled once an authoritative limit is available. The snapshot timestamp is shown so stale data can be distinguished from a fresh reading.

## Release and operational gates
- Apply the new migration only after the disposable migration-chain CI succeeds; this change does not apply it to the live database.
- Deploy the matching platform-admin Edge Function only after the migration is installed. Until then, the admin UI reports the snapshot as unavailable.
- Configure read-only Cloudflare analytics access and a supported Supabase metrics credential before exposing bandwidth, compute, quota, or remaining-capacity values.
- Image uploads already attempt client-side resizing and WebP conversion, with a 5 MB source cap and 1600 px maximum dimension. Verify browser support and fallback behavior in tests; unsupported browsers retain the validated source format.
- Review cache headers, lazy-loading and pagination on the public storefront separately; do not cache authenticated admin responses or private customer/order data.
- Run a measured load test on an isolated disposable environment before publishing capacity claims for 10, 100, or more restaurants.
