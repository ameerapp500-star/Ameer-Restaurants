import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261216120000_restrict_public_membership_helpers.sql', import.meta.url), 'utf8');

test('anonymous menu browsing keeps published visible categories and available items', () => {
  assert.match(migration, /public can view published visible categories[\s\S]*?to anon[\s\S]*?is_visible[\s\S]*?status = 'published'/);
  assert.match(migration, /public can view published available menu items[\s\S]*?to anon[\s\S]*?status <> 'hidden'[\s\S]*?status = 'published'/);
});

test('anonymous users cannot directly execute membership SECURITY DEFINER helpers', () => {
  assert.match(migration, /revoke all on function public\.has_restaurant_role\(uuid, public\.restaurant_member_role\[\]\) from public, anon/i);
  assert.match(migration, /revoke all on function public\.is_restaurant_member\(uuid\) from public, anon/i);
});

test('authenticated restaurant members retain draft preview access and edit permissions', () => {
  assert.match(migration, /authenticated can view public or member categories[\s\S]*?to authenticated[\s\S]*?is_restaurant_member/);
  assert.match(migration, /authenticated can view public or member menu items[\s\S]*?to authenticated[\s\S]*?is_restaurant_member/);
  assert.match(migration, /restaurant editors manage categories[\s\S]*?has_restaurant_role/);
  assert.match(migration, /restaurant editors manage menu items[\s\S]*?has_restaurant_role/);
});
