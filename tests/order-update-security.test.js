import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(
  new URL('../supabase/migrations/20261215360000_protect_order_updates.sql', import.meta.url),
  'utf8'
);

test('authenticated order updates are restricted to restaurant owners and managers', () => {
  assert.match(migration, /auth\\.role\\(\\)\\s*=\\s*'authenticated'/);
  assert.match(migration, /array\\['owner','manager'\\]::public\\.restaurant_member_role\\[\\]/);
  assert.match(migration, /Only restaurant owners and managers may update orders/);
});

test('authenticated order updates cannot change tenant, customer or financial snapshots', () => {
  const rows = migration.match(/if row\\(([\\s\\S]*?)\\) is distinct from row\\(([\\s\\S]*?)\\) then/);
  assert.ok(rows, 'both protected row snapshots must exist');
  for (const field of [
    'id', 'restaurant_id', 'customer_user_id', 'customer_name',
    'customer_phone', 'delivery_address', 'notes', 'currency',
    'subtotal_minor', 'delivery_fee_minor', 'total_minor',
    'created_at', 'idempotency_key', 'request_fingerprint'
  ]) {
    assert.match(rows[1], new RegExp('new\\\\.' + field + '\\\\b'));
    assert.match(rows[2], new RegExp('old\\\\.' + field + '\\\\b'));
  }
  assert.match(migration, /Order updates may change status only/);
  assert.match(migration, /before update on public\\.orders/);
});
