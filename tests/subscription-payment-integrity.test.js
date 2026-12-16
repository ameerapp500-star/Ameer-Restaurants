import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261215125058_subscription_payment_records_and_renewal.sql', import.meta.url), 'utf8');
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
  assert.match(paymentFunction, /where s\.id = p_subscription_id for update/);
});

test('renewal accepts only trialing, active, past-due or expired subscriptions', () => {
  assert.match(paymentFunction, /v_status not in \('trialing','active','past_due','expired'\)/);
});

test('renewal extends from the later of now or the current period end', () => {
  assert.match(paymentFunction, /v_start := greatest\(clock_timestamp\(\), coalesce\(v_end, clock_timestamp\(\)\)\)/);
  assert.match(paymentFunction, /then v_start \+ interval '1 year' else v_start \+ interval '1 month'/);
});

test('successful payment reactivates subscription and clears scheduled cancellation', () => {
  assert.match(paymentFunction, /set status = 'active'[\s\S]*?current_period_start = v_start, current_period_end = v_new_end,[\s\S]*?cancel_at_period_end = false/);
});

test('successful payment creates an immutable payment record and an audit event', () => {
  assert.match(paymentFunction, /insert into private\.subscription_payments/);
  assert.match(paymentFunction, /insert into private\.subscription_events[\s\S]*?'payment_received'/);
  assert.match(paymentFunction, /return query select v_payment_id, p_subscription_id/);
});
