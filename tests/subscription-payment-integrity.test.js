import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261215125058_subscription_payment_records_and_renewal.sql', import.meta.url), 'utf8');
const idempotencyMigration = await readFile(new URL('../supabase/migrations/20261216152612_idempotent_subscription_payment_recording.sql', import.meta.url), 'utf8');
const idempotentPaymentFunction = idempotencyMigration.slice(
  idempotencyMigration.indexOf('create or replace function public.platform_record_subscription_payment'),
  idempotencyMigration.indexOf('$function$;', idempotencyMigration.indexOf('create or replace function public.platform_record_subscription_payment')) + 11
);
const paymentFunction = migration.slice(
  migration.indexOf('create or replace function public.platform_record_subscription_payment'),
  migration.indexOf('create or replace function public.platform_list_subscription_payments')
);

test('manual payment renewal is restricted to a verified platform administrator', () => {
  assert.match(paymentFunction, /private\.platform_admins a where a\.user_id = p_actor_user_id/);
  assert.match(migration, /revoke all on function public\.platform_record_subscription_payment\([\s\S]*?\) from public, anon, authenticated;\s*grant execute[\s\S]*?to service_role;/);
});

test('manual payment must exactly match the selected plan amount and currency', () => {
  assert.match(paymentFunction, /p_currency <> v_plan_currency or p_amount_minor <> v_plan_price/);
});

test('renewal serializes against other subscription lifecycle changes', () => {
  assert.match(paymentFunction, /pg_advisory_xact_lock\(hashtextextended\(v_restaurant_id::text, 0\)\)/);
  assert.match(paymentFunction, /where s\.id = p_subscription_id\s+for update/);
});

test('renewal accepts only trialing, active, past-due or expired subscriptions', () => {
  assert.match(paymentFunction, /v_status not in \('trialing','active','past_due','expired'\)/);
});

test('renewal extends from the later of now or the current period end', () => {
  assert.match(paymentFunction, /v_start := greatest\(clock_timestamp\(\), coalesce\(v_end, clock_timestamp\(\)\)\)/);
  assert.match(paymentFunction, /then v_start \+ interval '1 year'\s+else v_start \+ interval '1 month'/);
});

test('successful payment reactivates subscription and clears scheduled cancellation', () => {
  assert.match(paymentFunction, /set status = 'active'[\s\S]*?current_period_start = v_start,\s*current_period_end = v_new_end,[\s\S]*?cancel_at_period_end = false/);
});

test('successful payment creates a payment record and an audit event', () => {
  assert.match(paymentFunction, /insert into private\.subscription_payments/);
  assert.match(paymentFunction, /insert into private\.subscription_events[\s\S]*?'payment_received'/);
  assert.match(paymentFunction, /return query select v_payment_id, p_subscription_id/);
});


test('payment RPC serializes each idempotency key before processing a renewal', () => {
  assert.match(idempotentPaymentFunction, /p_idempotency_key uuid/);
  assert.match(idempotentPaymentFunction, /subscription-payment:/);
  assert.match(idempotentPaymentFunction, /where p\.idempotency_key = p_idempotency_key/);
});

test('replaying the same payment key returns the original payment without inserting again', () => {
  assert.match(idempotentPaymentFunction, /if found then[\s\S]*?return query select v_existing_payment_id/);
  assert.match(idempotentPaymentFunction, /v_existing_amount <> p_amount_minor[\s\S]*?v_existing_currency <> p_currency/);
});

test('new payment records persist a unique idempotency key and disable the legacy RPC', () => {
  assert.match(idempotencyMigration, /create unique index if not exists subscription_payments_idempotency_key_uidx/);
  assert.match(idempotencyMigration, /revoke all on function public\.platform_record_subscription_payment\(uuid,bigint,text,text,text,text,uuid\)\s+from public, anon, authenticated, service_role/);
  assert.match(idempotencyMigration, /grant execute on function public\.platform_record_subscription_payment\(uuid,uuid,bigint,text,text,text,text,uuid\)\s+to service_role/);
});

test('replayed payment key rejects changed method, reference, or notes', () => {
  assert.match(idempotentPaymentFunction, /v_existing_payment_method <> p_payment_method/);
  assert.match(idempotentPaymentFunction, /v_existing_reference is distinct from nullif\(trim\(coalesce\(p_reference,''\)\), ''\)/);
  assert.match(idempotentPaymentFunction, /v_existing_notes is distinct from nullif\(trim\(coalesce\(p_notes,''\)\), ''\)/);
  assert.match(idempotentPaymentFunction, /'notes', nullif\(trim\(coalesce\(p_notes,''\)\), ''\)/);
});
