import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(
  new URL('../supabase/migrations/20261217225113_comprehensive_security_hardening.sql', import.meta.url),
  'utf8'
);
const creationStart = migration.indexOf('create or replace function public.create_restaurant_from_approved_application');
const creationEnd = migration.indexOf('$$;', creationStart) + 3;
const creationFunction = migration.slice(creationStart, creationEnd);

test('restaurant creation preserves authenticated self-service and draft-first publishing', () => {
  assert.ok(creationFunction.includes('auth.uid()'));
  assert.ok(creationFunction.includes('insert into public.restaurants'));
  assert.ok(creationFunction.includes("'draft'"));
  assert.ok(creationFunction.includes('return v_restaurant'));
  assert.ok(!creationFunction.includes('restaurant_applications'));
  assert.ok(!creationFunction.includes("status = 'approved'"));
  assert.ok(migration.includes('revoke all on function public.create_restaurant_from_approved_application'));
  assert.ok(migration.includes('grant execute on function public.create_restaurant_from_approved_application'));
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
  assert.ok(migration.includes('v_subtotal := v_subtotal + v_menu_item.price_minor::numeric * v_quantity'));
  assert.ok(migration.includes('total_minor = (v_subtotal + delivery_fee_minor)::bigint'));
  assert.ok(migration.includes('v_subtotal numeric := 0'));
  assert.ok(migration.includes('Order item amount is too large'));
  assert.ok(migration.includes('Order subtotal is too large'));
  assert.ok(migration.includes('Order total is too large'));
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
