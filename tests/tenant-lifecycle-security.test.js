import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const [orderEdge, orderIdempotency, orderGuard, expiry, subscriptionApi, paymentRpc,
  domains, domainEdge, staffInvites, staffWrites] = await Promise.all([
  read('../supabase/functions/submit-order/index.ts'),
  read('../supabase/migrations/20261215120508_idempotent_order_submission.sql'),
  read('../supabase/migrations/20261215120543_atomic_order_subscription_guard.sql'),
  read('../supabase/migrations/20261215120538_serialize_subscription_expiry.sql'),
  read('../supabase/functions/platform-subscriptions/index.ts'),
  read('../supabase/migrations/20261215125058_subscription_payment_records_and_renewal.sql'),
  read('../supabase/migrations/20261215120443_restaurant_custom_domains.sql'),
  read('../supabase/functions/restaurant-domains/index.ts'),
  read('../supabase/migrations/20261215120458_staff_invitations.sql'),
  read('../supabase/migrations/20261215120500_lock_staff_membership_writes.sql'),
]);

test('order submission accepts only documented fields and validates idempotency keys', () => {
  assert.match(orderEdge, /allowedOrderFields = new Set/);
  assert.match(orderEdge, /Object\.keys\(body\)\.some\(key => !allowedOrderFields\.has\(key\)\)/);
  assert.match(orderEdge, /idempotency_key/);
  assert.match(orderEdge, /readBoundedBody\(request, 64 \* 1024\)/);
});

test('order submission derives price and menu ownership in the database, not from the browser', () => {
  assert.match(orderIdempotency, /where id = \(v_item->>'menu_item_id'\)::uuid[\s\S]*?and restaurant_id = v_restaurant\.id[\s\S]*?and status = 'available'/);
  assert.match(orderIdempotency, /v_menu_item\.price_minor/);
  assert.match(orderIdempotency, /item_name_snapshot, unit_price_minor, quantity, line_total_minor/);
  assert.match(orderIdempotency, /Duplicate order items are not allowed/);
});

test('order retries replay the original order and reject changed payloads under the same key', () => {
  assert.match(orderIdempotency, /pg_advisory_xact_lock/);
  assert.match(orderIdempotency, /orders_restaurant_idempotency_key_uidx/);
  assert.match(orderIdempotency, /v_existing\.request_fingerprint <> v_fingerprint/);
  assert.match(orderIdempotency, /'idempotent_replay', true/);
  assert.match(orderIdempotency, /'idempotent_replay', false/);
});

test('order rate limits are consumed transactionally only for new orders', () => {
  assert.match(orderIdempotency, /consume_order_rate_limit\(v_restaurant\.id, p_ip_hash\)/);
  assert.match(orderIdempotency, /if not public\.consume_order_rate_limit/);
  assert.ok(orderIdempotency.indexOf('if found then') < orderIdempotency.indexOf('consume_order_rate_limit'));
  assert.match(orderEdge, /ORDER_RATE_LIMIT_SALT/);
  assert.match(orderEdge, /sha256\(/);
});

test('database rechecks subscription entitlement atomically when accepting orders', () => {
  assert.match(orderGuard, /before insert or update of restaurant_id on public\.orders/);
  assert.match(orderGuard, /pg_advisory_xact_lock/);
  assert.match(orderGuard, /s\.status in \('trialing', 'active'\)/);
  assert.match(orderGuard, /s\.current_period_end > clock_timestamp\(\)/);
  assert.match(orderGuard, /Restaurant subscription is not current/);
});

test('subscription expiry serializes against concurrent subscription and order operations', () => {
  assert.match(expiry, /for v_restaurant_id in[\s\S]*?order by s\.restaurant_id/);
  assert.match(expiry, /pg_advisory_xact_lock/);
  assert.match(expiry, /s\.current_period_end <= clock_timestamp\(\)/);
  assert.match(expiry, /insert into private\.subscription_events/);
  assert.match(expiry, /revoke all on function public\.platform_expire_ended_subscriptions\(\) from public, anon, authenticated/);
  assert.match(expiry, /grant execute on function public\.platform_expire_ended_subscriptions\(\) to service_role/);
});

test('platform subscription actions require the platform-admin identity and bounded trial assignment', () => {
  assert.match(subscriptionApi, /caller\.rpc\("is_current_platform_admin"\)/);
  assert.match(subscriptionApi, /if \(admin !== true\)/);
  assert.match(subscriptionApi, /days < 1 \|\| days > 90/);
  assert.match(subscriptionApi, /platform_assign_restaurant_trial/);
  assert.match(subscriptionApi, /platform_schedule_subscription_cancellation/);
});

test('manual subscription payments must match the exact plan price and currency', () => {
  assert.match(subscriptionApi, /body\.action === "record_payment"/);
  assert.match(paymentRpc, /p_amount_minor <> v_plan_price/);
  assert.match(paymentRpc, /p_currency <> v_plan_currency/);
  assert.match(paymentRpc, /p_payment_method not in \('cash','bank_transfer','zaincash','other'\)/);
  assert.match(paymentRpc, /insert into private\.subscription_payments/);
  assert.match(paymentRpc, /update private\.restaurant_subscriptions[\s\S]*?status = 'active'/);
});

test('subscription payment records and payment history remain private and service-role-only', () => {
  assert.match(paymentRpc, /alter table private\.subscription_payments enable row level security/);
  assert.match(paymentRpc, /revoke all on private\.subscription_payments from public, anon, authenticated/);
  assert.match(paymentRpc, /revoke all on function public\.platform_record_subscription_payment[\s\S]*?from public, anon, authenticated/);
  assert.match(paymentRpc, /grant execute on function public\.platform_record_subscription_payment[\s\S]*?to service_role/);
  assert.match(paymentRpc, /grant execute on function public\.platform_list_subscription_payments\(\) to service_role/);
});

test('custom domains require owner role, valid hostname and an entitled current plan', () => {
  assert.match(domains, /auth\.uid\(\) is null/);
  assert.match(domains, /array\['owner'\]::public\.restaurant_member_role\[\]/);
  assert.match(domains, /p\.custom_domain_enabled = true/);
  assert.match(domains, /s\.current_period_end > now\(\)/);
  assert.match(domains, /hostname = lower\(hostname\)/);
  assert.match(domains, /This domain is already registered to another restaurant/);
});

test('domain verification checks authenticated ownership and exact DNS token before service RPC', () => {
  assert.match(domainEdge, /auth\.auth\.getUser\(token\)/);
  assert.match(domainEdge, /membership\.data\?\.role !== "owner"/);
  assert.match(domainEdge, /_ameer-verify\./);
  assert.match(domainEdge, /value === domain\.verification_token/);
  assert.match(domainEdge, /service\.rpc\("mark_restaurant_domain_verified"/);
  assert.match(domains, /grant execute on function public\.mark_restaurant_domain_verified[\s\S]*?to service_role/);
});

test('staff invitations store only token hashes and permit manager/editor roles', () => {
  assert.match(staffInvites, /token_hash text not null unique/);
  assert.match(staffInvites, /digest\(v_token,'sha256'\)/);
  assert.match(staffInvites, /gen_random_bytes\(32\)/);
  assert.match(staffInvites, /p_role not in \('manager','editor'\)/);
  assert.match(staffInvites, /expires_at <= now\(\)/);
});

test('staff invitations are single-use, email-bound and owner-controlled', () => {
  assert.match(staffInvites, /auth\.uid\(\) is null/);
  assert.match(staffInvites, /u\.email_confirmed_at is not null/);
  assert.match(staffInvites, /v_inv\.email <> v_email/);
  assert.match(staffInvites, /v_inv\.accepted_at is not null/);
  assert.match(staffInvites, /v_inv\.revoked_at is not null/);
  assert.match(staffInvites, /pg_advisory_xact_lock/);
});

test('staff membership writes are revoked from browser roles and owner RPCs cannot alter owner accounts', () => {
  assert.match(staffWrites, /revoke insert, update, delete on public\.restaurant_members from authenticated/);
  assert.match(staffWrites, /rm\.role <> 'owner'/);
  assert.match(staffWrites, /p_role not in \('manager','editor'\)/);
  assert.match(staffWrites, /grant execute on function public\.update_restaurant_staff_role[\s\S]*?to authenticated/);
  assert.match(staffWrites, /grant execute on function public\.remove_restaurant_staff_member[\s\S]*?to authenticated/);
});

test('order service reports missing origin configuration without referencing a later local reply binding', () => {
  const guard = orderEdge.indexOf('if (!allowedOrigin) return response(503');
  const localReply = orderEdge.indexOf('const reply = (status: number');
  assert.ok(guard >= 0 && localReply > guard);
});
