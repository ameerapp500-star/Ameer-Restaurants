import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261216140000_index_uncovered_foreign_keys.sql', import.meta.url), 'utf8');

const indexes = [
  ['private.platform_admin_audit', 'actor_user_id'],
  ['private.platform_admin_audit', 'restaurant_id'],
  ['private.platform_admins', 'created_by'],
  ['private.restaurant_staff_invitations', 'accepted_user_id'],
  ['private.restaurant_staff_invitations', 'invited_by'],
  ['private.restaurant_subscriptions', 'created_by'],
  ['private.restaurant_subscriptions', 'plan_id'],
  ['private.subscription_events', 'actor_user_id'],
  ['private.subscription_events', 'subscription_id'],
  ['private.subscription_payments', 'received_by'],
  ['private.subscription_payments', 'subscription_id'],
  ['public.order_items', 'menu_item_id'],
  ['public.orders', 'customer_user_id'],
];

test('all 13 foreign keys flagged by the database linter receive covering indexes', () => {
  for (const [table, column] of indexes) {
    const escapedTable = table.replace('.', '\\.');
    const escapedColumn = column.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&');
    assert.match(
      migration,
      new RegExp('create index if not exists [a-z0-9_]+\\s+on ' + escapedTable + '\\s*\\(' + escapedColumn + '\\)', 'i'),
      `Missing index for ${table}(${column})`
    );
  }
});

test('foreign-key index migration is additive and safe to rerun', () => {
  assert.equal((migration.match(/create index if not exists/gi) || []).length, 13);
  assert.doesNotMatch(migration, /\\b(drop|delete|truncate|alter\\s+table)\\b/i);
});
