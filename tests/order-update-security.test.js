import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(
  new URL('../supabase/migrations/20261215360000_protect_order_updates.sql', import.meta.url),
  'utf8'
);

test('authenticated order updates are restricted to restaurant owners and managers', () => {
  assert.match(migration, /auth\.role\(\)\s*=\s*'authenticated'/);
  assert.match(migration, /array\['owner','manager'\]::public\.restaurant_member_role\[\]/);
  assert.match(migration, /Only restaurant owners and managers may update orders/);
});

test('authenticated order updates cannot change tenant, customer or financial snapshots', () => {
  for (const field of [
    'id', 'restaurant_id', 'customer_user_id', 'customer_name',
    'customer_phone', 'delivery_address', 'notes', 'currency',
    'subtotal_minor', 'delivery_fee_minor', 'total_minor',
    'created_at', 'idempotency_key', 'request_fingerprint'
  ]) {
    assert.match(migration, new RegExp('new\\.' + field + '\\s*,'));
    assert.match(migration, new RegExp('old\\.' + field + '\\s*,'));
  }
  assert.match(migration, /Order updates may change status only/);
  assert.match(migration, /before update on public\.orders/);
});

const subscriptionGuardMigration = await readFile(
  new URL('../supabase/migrations/20261215370000_limit_subscription_guard_to_new_orders.sql', import.meta.url),
  'utf8'
);

test('subscription entitlement guard applies to new orders only, not status updates', () => {
  assert.match(subscriptionGuardMigration, /drop trigger if exists orders_require_current_subscription on public\.orders/i);
  assert.match(subscriptionGuardMigration, /before insert on public\.orders/i);
  assert.doesNotMatch(subscriptionGuardMigration, /before insert or update/i);
  assert.match(subscriptionGuardMigration, /existing orders remain manageable after expiry/i);
});
