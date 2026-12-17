import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(
  new URL('../supabase/migrations/20261218010000_harden_owner_order_correction_input.sql', import.meta.url),
  'utf8'
);

test('owner order correction rejects SQL NULL and non-array JSON before touching order items', () => {
  const nullGuard = migration.indexOf("if p_items is null or jsonb_typeof(p_items) is distinct from 'array' then");
  const lengthGuard = migration.indexOf('if jsonb_array_length(p_items) < 1');
  const deleteItems = migration.indexOf('delete from public.order_items where order_id = p_order_id');
  assert.ok(nullGuard >= 0, 'SQL NULL and non-array JSON must be rejected');
  assert.ok(lengthGuard > nullGuard, 'array length must be checked only after the type guard');
  assert.ok(deleteItems > lengthGuard, 'invalid input must be rejected before order items are deleted');
});

test('owner order correction validates all items and locks menu rows before deleting existing items', () => {
  const validationLoop = migration.indexOf('for v_item in select value from jsonb_array_elements(p_items)');
  const menuLock = migration.indexOf('for share;');
  const deleteItems = migration.indexOf('delete from public.order_items where order_id = p_order_id');
  assert.ok(validationLoop >= 0 && menuLock > validationLoop && deleteItems > menuLock);
  assert.match(migration, /coalesce\(v_item->>'menu_item_id', ''\) !~\*/);
  assert.match(migration, /coalesce\(v_item->>'quantity', ''\) !~/);
});

test('owner order correction rejects empty and oversized arrays', () => {
  assert.match(migration, /jsonb_array_length\(p_items\) < 1 or jsonb_array_length\(p_items\) > 50/);
});

test('owner order correction reloads item names and prices inside the same restaurant', () => {
  assert.match(migration, /where id = \(v_item->>'menu_item_id'\)::uuid\s+and restaurant_id = p_restaurant_id\s+and status in \('available','sold_out'\)/);
  assert.match(migration, /v_menu_item\.name, v_menu_item\.price_minor, v_quantity/);
});

test('owner order correction guards item, subtotal, and total bigint overflow', () => {
  assert.match(migration, /v_menu_item\.price_minor::numeric \* v_quantity > 9223372036854775807/);
  assert.match(migration, /v_subtotal > 9223372036854775807/);
  assert.match(migration, /v_subtotal \+ v_order\.delivery_fee_minor::numeric > 9223372036854775807/);
});
