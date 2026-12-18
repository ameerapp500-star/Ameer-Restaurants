# Subscription payment idempotency deployment runbook

## Scope

This runbook coordinates the already-staged subscription payment idempotency migration, the `platform-subscriptions` Edge Function, and the platform admin client. It does not authorize a production release or a database mutation.

## Current verified development contract

- The admin client creates and reuses a key for an exact retry.
- The client sends `idempotency_key` to `platform-subscriptions`.
- The Edge Function validates the UUID and forwards it as `p_idempotency_key`.
- The migration adds a unique partial index, replaces the old RPC signature, and grants the new signature only to `service_role`.
- Reusing a key with changed payment details is rejected.
- The live Supabase project was previously checked and did not yet list this migration as applied. Re-check immediately before any deployment; never infer live state from the repository.

## Required deployment order (approval required)

1. Confirm the target project is the intended Supabase project and take/verify a recoverable backup.
2. Re-check the migration history and inspect existing payment rows for unexpected data or schema drift.
3. Review the migration SQL and obtain explicit owner approval before applying it. Do not run it automatically from CI.
4. Apply the migration once, then verify the new column, partial unique index, function signature, and grants in the live database.
5. Deploy the matching `platform-subscriptions` Edge Function source from the same development commit. Do not deploy the new client against an old function or the new function against the old RPC signature.
6. Verify the deployed function version and confirm its payment action passes `p_idempotency_key`.
7. Run controlled tests in a non-production test subscription: first payment, exact retry with the same key, same key with changed amount, changed currency, changed method, changed reference, and changed notes.
8. Confirm one payment row and one renewal event for the exact retry; confirm changed-payload retries are rejected without extending the period.
9. Only after backend verification, test the admin UI retry flow and inspect the payment ledger.
10. Keep the restaurant test record in Draft. Do not publish it or run production payments as part of this test.

## Stop conditions

Stop and investigate if the migration is already partially applied, the legacy RPC is still executable by `service_role`, the new RPC signature is missing, the Edge Function version does not match the branch source, a retry creates another payment row, or a changed payload is accepted.

## Release boundary

All code changes remain on `storefront-olive-refresh`. No merge to `main`, production deployment, database migration, or publication of `ameer-test` is authorized by this runbook.
