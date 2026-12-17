import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(
  new URL('../supabase/migrations/20261217190000_comprehensive_security_hardening.sql', import.meta.url),
  'utf8'
);

test('restaurant creation requires a locked approved application for the signed-in owner', () => {
  assert.ok(migration.includes('auth.uid()'));
  assert.ok(migration.includes("a.owner_user_id = v_user_id and a.status = 'approved'"));
  assert.ok(migration.includes('for update'));
  assert.ok(migration.includes('الحصول على موافقة الإدارة أولاً'));
  assert.ok(migration.includes("set status = 'used', used_at = now()"));
  assert.ok(migration.includes('revoke all on function public.create_restaurant_from_approved_application'));
});

test('order correction rejects null, non-array and empty item lists before destructive writes', () => {
  const guard = migration.indexOf("if p_items is null or jsonb_typeof(p_items) is distinct from 'array'");
  const deletion = migration.indexOf('delete from public.order_items where order_id = p_order_id');
  assert.ok(guard >= 0, 'NULL and non-array guard must exist');
  assert.ok(deletion > guard, 'validation must happen before deleting existing order items');
  assert.ok(migration.includes('jsonb_array_length(p_items) < 1'));
  assert.ok(migration.includes('jsonb_array_length(p_items) > 50'));
});

test('order correction scopes menu items to the restaurant and recalculates totals', () => {
  assert.ok(migration.includes('restaurant_id = p_restaurant_id'));
  assert.ok(migration.includes('v_subtotal := v_subtotal + v_menu_item.price_minor * v_quantity'));
  assert.ok(migration.includes('total_minor = v_subtotal + delivery_fee_minor'));
});

test('order correction rejects malformed item ids and quantities before deleting existing rows', () => {
  assert.ok(migration.includes("jsonb_typeof(v_item) is distinct from 'object'"));
  assert.ok(migration.includes("coalesce(v_item->>'menu_item_id', '') !~*"));
  assert.ok(migration.includes("coalesce(v_item->>'quantity', '') !~"));
  const itemValidation = migration.indexOf("jsonb_typeof(v_item) is distinct from 'object'");
  const deletion = migration.indexOf('delete from public.order_items where order_id = p_order_id');
  assert.ok(itemValidation >= 0 && deletion > itemValidation, 'item fields must be validated before deleting existing rows');
});

test('reviewer foreign key index is included', () => {
  assert.ok(migration.includes('create index if not exists restaurant_applications_reviewed_by_idx'));
});
