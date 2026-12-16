import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const [invitations, membershipLock, roles, dashboard] = await Promise.all([
  read('../supabase/migrations/20261215180000_staff_invitations.sql'),
  read('../supabase/migrations/20261215190000_lock_staff_membership_writes.sql'),
  read('../docs/STAFF_PERMISSIONS.md'),
  read('../src/lib/dashboard-ui.js')
]);

test('staff invitations are owner-only, limited to manager/editor, normalized and single-use', () => {
  assert.ok(invitations.includes('create_restaurant_staff_invitation('));
  assert.ok(invitations.includes("array['owner']::public.restaurant_member_role[]"));
  assert.match(invitations, /p_role not in \('manager','editor'\)/);
  assert.match(invitations, /v_email := lower\(trim\(p_email\)\)/);
  assert.match(invitations, /extensions\.digest\(v_token,'sha256'\)/);
  assert.match(invitations, /now\(\)\+interval '7 days'/);
  assert.match(invitations, /v_inv\.expires_at <= now\(\)/);
  assert.match(invitations, /v_inv\.accepted_at is not null/);
  assert.match(invitations, /v_inv\.revoked_at is not null/);
});

test('invitation acceptance requires a confirmed matching email and locks the invitation before consuming it', () => {
  assert.match(invitations, /u\.email_confirmed_at is not null/);
  assert.match(invitations, /v_inv\.email <> v_email/);
  assert.match(invitations, /perform pg_advisory_xact_lock/);
  assert.match(invitations, /for update/);
  assert.match(invitations, /update private\.restaurant_staff_invitations[\s\S]*?accepted_at = now\(\), accepted_user_id = auth\.uid\(\)/);
});

test('browser users cannot directly write memberships and only owners can manage staff', () => {
  assert.match(membershipLock, /revoke insert, update, delete on public\.restaurant_members from authenticated/);
  assert.match(membershipLock, /p_role not in \('manager','editor'\)/);
  assert.match(membershipLock, /rm\.role <> 'owner'/);
  assert.match(membershipLock, /has_restaurant_role\([\s\S]*?array\['owner'\]/);
  assert.match(membershipLock, /grant execute on function public\.update_restaurant_staff_role/);
  assert.match(membershipLock, /grant execute on function public\.remove_restaurant_staff_member/);
});

test('staff UI exposes owner controls while preserving the original owner identity', () => {
  assert.match(dashboard, /const isOwner = activeRole === 'owner'/);
  assert.match(dashboard, /isOwner \? '<button data-tab="staff">الموظفون/);
  assert.match(dashboard, /member\.role==='owner'\?'<span class="dash-role-label">المالك الأصلي/);
  assert.match(roles, /The original owner cannot be changed or removed/);
  assert.match(roles, /Editors can read order information but cannot update an order/);
});
