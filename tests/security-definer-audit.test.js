import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const paths = [
  '../supabase/migrations/20261215030000_platform_admin_control.sql',
  '../supabase/migrations/20261215130000_restaurant_custom_domains.sql',
  '../supabase/migrations/20261215180000_staff_invitations.sql',
  '../supabase/migrations/20261215190000_lock_staff_membership_writes.sql',
  '../supabase/migrations/20261215340000_safe_empty_category_delete.sql',
  '../supabase/migrations/20261216120000_restrict_public_membership_helpers.sql',
  '../supabase/migrations/20261218010000_harden_owner_order_correction_input.sql',
];
const sources = await Promise.all(paths.map(path => readFile(new URL(path, import.meta.url), 'utf8')));
const source = sources.join('\n');

test('privileged SECURITY DEFINER functions in critical migrations use an empty search_path', () => {
  const blocks = source.match(/create\s+or\s+replace\s+function[\s\S]*?\$\$;/gi) || [];
  const privileged = blocks.filter(block => /security\s+definer/i.test(block));
  assert.ok(privileged.length >= 11, 'security-sensitive RPC coverage should not silently shrink');
  for (const block of privileged) assert.match(block, /set\s+search_path\s*(?:to|=)\s*''/i);
});

test('staff invitation RPCs require authenticated identity and revoke anonymous execution', () => {
  const staff = sources[2];
  for (const name of ['create_restaurant_staff_invitation','list_restaurant_staff_invitations','revoke_restaurant_staff_invitation','accept_restaurant_staff_invitation']) {
    assert.match(staff, new RegExp('revoke all on function public\\.' + name + '\\('));
    assert.match(staff, /from public, anon/i);
  }
  assert.match(staff, /auth\.uid\(\) is null/);
  assert.match(staff, /array\['owner'\]/);
  assert.match(staff, /v_inv\.email <> v_email/);
});

test('platform administration mutations remain service-role-only', () => {
  const admin = sources[0];
  assert.match(admin, /revoke all on function public\.platform_admin_set_restaurant_status\(uuid,text,uuid\) from public, anon, authenticated/i);
  assert.match(admin, /grant execute on function public\.platform_admin_set_restaurant_status\(uuid,text,uuid\) to service_role/i);
  assert.match(admin, /revoke all on function public\.platform_admin_recent_audit\(\) from public, anon, authenticated/i);
  assert.match(admin, /grant execute on function public\.platform_admin_recent_audit\(\) to service_role/i);
});

test('membership helper RPCs are not anonymously executable', () => {
  const helpers = sources[5];
  assert.match(helpers, /revoke all on function public\.has_restaurant_role\(uuid, public\.restaurant_member_role\[\]\) from public, anon/i);
  assert.match(helpers, /revoke all on function public\.is_restaurant_member\(uuid\) from public, anon/i);
});

test('owner order correction RPC is scoped, protected, and not executable by anon or PUBLIC', () => {
  const correction = sources[6];
  assert.match(correction, /auth\.uid\(\) is null/);
  assert.match(correction, /array\['owner','manager'\]/);
  assert.match(correction, /where id = p_order_id and restaurant_id = p_restaurant_id/);
  assert.match(correction, /set search_path = ''/);
  assert.match(correction, /revoke all on function public\.owner_edit_restaurant_order\(uuid, uuid, jsonb\) from public, anon/i);
  assert.match(correction, /grant execute on function public\.owner_edit_restaurant_order\(uuid, uuid, jsonb\) to authenticated/i);
});
