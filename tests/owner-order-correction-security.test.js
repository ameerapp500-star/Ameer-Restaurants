import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(
  new URL('../supabase/migrations/20261217190000_comprehensive_security_hardening.sql', import.meta.url),
  'utf8'
);

test('owner order correction rejects SQL NULL and non-array JSON before touching order items', () => {
  const nullGuard = migration.indexOf("if p_items is null or jsonb_typeof(p_items) is distinct from 'array' then");
  const lengthGuard = migration.indexOf('if jsonb_array_length(p_items) < 1');
  const deleteItems = migration.indexOf('delete from public.order_items where order_id = p_order_id');
  assert.ok(nullGuard >= 0);
  assert.ok(lengthGuard > nullGuard);
  assert.ok(deleteItems > lengthGuard);
});

test('owner order correction validates and locks all menu items before deleting existing order items', () => {
  const validationLoop = migration.indexOf('for v_item in select value from jsonb_array_elements(p_items)');
  const menuLock = migration.indexOf('for share;');
  const deleteItems = migration.indexOf('delete from public.order_items where order_id = p_order_id');
  assert.ok(validationLoop >= 0 && menuLock > validationLoop && deleteItems > menuLock);
  assert.match(migration, /coalesce\(v_item->>'menu_item_id', ''\) !~\*/);
  assert.match(migration, /coalesce\(v_item->>'quantity', ''\) !~/);
});

test('owner order correction protects item, subtotal, and final total from bigint overflow', () => {
  assert.match(migration, /v_menu_item\.price_minor::numeric \* v_quantity > 9223372036854775807/);
  assert.match(migration, /v_subtotal > 9223372036854775807/);
  assert.match(migration, /v_subtotal \+ v_order\.delivery_fee_minor::numeric > 9223372036854775807/);
});
