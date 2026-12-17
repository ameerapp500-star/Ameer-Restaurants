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
