import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(
  new URL('../supabase/migrations/20261217190000_comprehensive_security_hardening.sql', import.meta.url),
  'utf8'
);

test('restaurant creation requires a locked approved application for the signed-in owner', () => {
  assert.match(migration, /auth\.uid\(\)/);
  assert.match(migration, /a\.owner_user_id = v_user_id and a\.status = 'approved'/);
  assert.match(migration, /for update/);
  assert.match(migration, /if not found then[\s\S]*?الحصول على موافقة الإدارة أولاً/);
  assert.match(migration, /set status = 'used', used_at = now\(\)/);
  assert.match(migration, /revoke all on function public\.create_restaurant_from_approved_application[\s\S]*?to authenticated/);
});

test('order correction rejects null, non-array and empty item lists before destructive writes', () => {
  const guard = migration.indexOf("if p_items is null or jsonb_typeof(p_items) is distinct from 'array'");
  const deletion = migration.indexOf('delete from public.order_items where order_id = p_order_id');
  assert.ok(guard >= 0, 'NULL and non-array guard must exist');
  assert.ok(deletion > guard, 'validation must happen before deleting existing order items');
  assert.match(migration, /jsonb_array_length\(p_items\) < 1/);
  assert.match(migration, /jsonb_array_length\(p_items\) > 50/);
});

test('order correction continues to scope menu items to the restaurant and recalculate totals', () => {
  assert.match(migration, /restaurant_id = p_restaurant_id/);
  assert.match(migration, /v_subtotal := v_subtotal \+ v_menu_item\.price_minor \* v_quantity/);
  assert.match(migration, /total_minor = v_subtotal \+ delivery_fee_minor/);
});

test('order correction rejects missing or malformed item fields before deleting existing rows', () => {
  assert.match(migration, /jsonb_typeof\(v_item\) is distinct from 'object'/);
  assert.match(migration, /nullif\(v_item->>'menu_item_id', ''\) is null/);
  assert.match(migration, /v_item->>'menu_item_id'\) !~\* '\^\[0-9a-f\]\{8\}/);
  assert.match(migration, /coalesce\(\(v_item->>'quantity'\) !~ '\^\[0-9\]\{1,2\}\
  const itemValidation = migration.indexOf("jsonb_typeof(v_item) is distinct from 'object'");
  const deletion = migration.indexOf('delete from public.order_items where order_id = p_order_id');
  assert.ok(itemValidation >= 0 && deletion > itemValidation, 'item fields must be validated before deleting existing rows');
});
, true\)/);
  assert.match(migration, /create index if not exists restaurant_applications_reviewed_by_idx/);
  const itemValidation = migration.indexOf("jsonb_typeof(v_item) is distinct from 'object'");
  const deletion = migration.indexOf('delete from public.order_items where order_id = p_order_id');
  assert.ok(itemValidation >= 0 && deletion > itemValidation, 'item fields must be validated before deleting existing rows');
});
