# Platform hardening release checklist

This document records the safe release order for PR #2. It is a checklist, not authorization to change the live Supabase project or production branches.

## Verified against the live project (read-only)
- The live `restaurant_applications` table has `status`, `reviewed_at`, `used_at`, and `updated_at`; its status constraint already permits `pending`, `approved`, `rejected`, and `used`.
- The live `create_restaurant_from_approved_application` function has the same 10-argument signature and `restaurants` return type used by the migration. The migration preserves its current self-service behavior and draft-first insert; it does not reintroduce an approval gate.
- The live `owner_edit_restaurant_order` function has the same 3-argument signature and `jsonb` return type used by the migration.
- Live restaurant triggers include owner bootstrap and automatic trial creation. The migration's restaurant insert continues to use the existing trigger path.
- Live order/menu enums include the statuses referenced by the migration.
- The platform admin RPCs used by the new Edge Function already exist, and the live function privilege listing restricts their execution to the service role.
- These checks were read-only. No live data, schema, function, or deployment was changed.

## Important preview limitation
The frontend preview for `hardening-bundle-dec17` is deployed, but the live Supabase `platform-admin` Edge Function is still version 12. That deployed version returns only the application list and supports application review; it does not yet return the new overview/stats/audit data or handle suspend/restore actions. Therefore, the preview can render the new layout with fallback/empty sections, but the new platform-wide controls cannot be fully verified until the matching Edge Function is deployed with explicit approval.

## Release sequence
1. Keep PR #2 as Draft while reviewing the migration and API compatibility.
2. Test the SQL migration on a separate non-production database with representative test records. Do not create a paid Supabase branch or incur a charge without approval.
3. Confirm a suitable backup/restore path for the live project before any live schema change.
4. With explicit approval, apply the SQL migration to the live project.
5. With separate explicit approval, deploy the matching `platform-admin` Edge Function. This is a live service replacement.
6. Verify admin overview, application approval/rejection, restaurant suspension/restoration, audit history, and subscription controls using a dedicated test restaurant. Keep `ameer-test` unpublished.
7. Merge only to `storefront-olive-refresh` after review and approval. Do not merge to `main` or publish production without separate approval.

## Test coverage limits
Earlier CI run 50082935939 exposed malformed JavaScript test syntax, and follow-up review found malformed SQL validation text. Both were repaired. The subsequent compatibility review also caught and removed an unintended approval gate that would have broken the existing self-service restaurant-creation flow. CI run 50084300378 passed on commit 51b72a8 after the self-service compatibility fix and overflow-safe numeric order totals: dependency install, high/critical vulnerability audit, all automated tests, production build, and preview artifact upload. This is still static SQL source coverage, not a PostgreSQL integration test. The hardening tests remain static source assertions; they do not execute PostgreSQL functions or prove live Edge Function behavior. A separate database integration test is still required before treating the SQL changes as fully validated.


## Additional Supabase advisor findings (read-only review)
- Auth leaked-password protection is disabled. Enabling it is a worthwhile account-security improvement, but it changes live Auth behavior; leave it off until the project owner explicitly approves the setting change.
- Supabase reports 16 SECURITY DEFINER functions executable by authenticated users. This is not automatically a vulnerability: several are intended authenticated RPCs and must perform their own authorization checks. Review each function's grants and internal role/ownership checks before changing privileges; do not mass-revoke.
- Five private-schema tables have RLS enabled without policies. These are in the non-exposed `private` schema and appear intentionally inaccessible through normal client APIs; verify schema exposure and grants before adding policies.
- The advisor identified an unindexed foreign key on `restaurant_applications.reviewed_by`. The migration now adds `restaurant_applications_reviewed_by_idx` with `IF NOT EXISTS`.
- Several indexes are reported unused. Do not remove them based on a short observation window; usage depends on workload and can be low in a new project.

## Order-edit payload validation refinement
The migration now rejects JSON items that are not objects, missing/empty/non-UUID menu item IDs, and missing or malformed quantities before deleting existing order rows. It also uses numeric intermediate calculations and checks item, subtotal, and total amounts before casting to bigint, avoiding arithmetic overflow. This closes a NULL-comparison edge case in the earlier validation expression. It also preserves the self-service restaurant-creation RPC confirmed in the existing lifecycle migration and frontend callsite. Static regression assertions cover this compatibility requirement. PostgreSQL integration tests are still required before live rollout.
