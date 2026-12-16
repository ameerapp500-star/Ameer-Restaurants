import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const migration = read('../supabase/migrations/20261216180000_restaurant_owner_application_gate.sql');
const service = read('../src/lib/restaurant-service.js');
const dashboard = read('../src/lib/dashboard-ui.js');
const adminUi = read('../src/lib/platform-admin-ui.js');
const adminFunction = read('../supabase/functions/platform-admin/index.ts');

test('applications are owner-readable but cannot be inserted or modified directly', () => {
  assert.match(migration,/alter table public\.restaurant_applications enable row level security/i);
  assert.match(migration,/owners view their own restaurant applications[\s\S]*owner_user_id\s*=\s*\(select auth\.uid\(\)\)/i);
  assert.match(migration,/revoke all on public\.restaurant_applications from public, anon, authenticated/i);
  assert.match(migration,/grant select on public\.restaurant_applications to authenticated, service_role/i);
});
test('direct restaurant inserts are revoked and the old policy is removed', () => {
  assert.match(migration,/drop policy if exists "owners create restaurants"/i);
  assert.match(migration,/revoke insert on public\.restaurants from public, anon, authenticated/i);
  assert.match(migration,/create_restaurant_from_approved_application/i);
});
test('application submission requires authentication and validates business evidence', () => {
  assert.match(migration,/function public\.submit_restaurant_application/i);
  assert.match(migration,/v_user_id is null/i);
  assert.match(migration,/p_proof_notes[\s\S]*between 10 and 1000/i);
  assert.match(migration,/p_evidence_url[\s\S]*https:\/\//i);
  assert.match(migration,/status in \('pending','approved'\)/i);
});
test('tenant creation requires an approved application owned by the caller and consumes it', () => {
  assert.match(migration,/a\.owner_user_id\s*=\s*v_user_id\s+and\s+a\.status\s*=\s*'approved'/i);
  assert.match(migration,/lower\(trim\(p_name\)\) <> lower\(trim\(v_application\.business_name\)\)/i);
  assert.match(dashboard,/اسم المطعم المعتمد[\s\S]*readonly/);
  assert.match(migration,/p_currency is null or p_currency not in/i);
  assert.match(migration,/p_locale is null or p_locale not in/i);
  assert.match(migration,/set status\s*=\s*'used'[\s\S]*used_at\s*=\s*now\(\)/i);
  assert.match(service,/client\.rpc\('create_restaurant_from_approved_application'/);
  assert.doesNotMatch(service,/client\.from\('restaurants'\)\.insert/);
});
test('dashboard shows pending, approved and rejected states rather than automatic creation', () => {
  assert.match(dashboard,/submitRestaurantApplication/);
  assert.match(dashboard,/طلبك قيد المراجعة/);
  assert.match(dashboard,/تمت الموافقة على طلبك/);
  assert.match(dashboard,/ملاحظة الإدارة/);
  assert.match(dashboard,/bindApplicationForm/);
  assert.doesNotMatch(dashboard,/workspace\(\);createForm\(\);return/);
});
test('platform admin reviews applications through the protected Edge Function', () => {
  assert.match(migration,/private\.platform_admins pa where pa\.user_id\s*=\s*p_actor_user_id/i);
  assert.match(migration,/grant execute on function public\.platform_admin_review_restaurant_application[\s\S]*to service_role/i);
  assert.match(adminFunction,/approve_application/);
  assert.match(adminFunction,/platform_admin_review_restaurant_application/);
  assert.match(adminFunction,/restaurant_applications["']\)\.select\(/);
  assert.match(adminFunction,/\.eq\("status", "pending"\)/);
  assert.match(adminFunction,/applications: applications\.data \|\| \[\]/);
  assert.match(adminFunction,/applications\.error/);
  assert.match(adminUi,/data-approve-application/);
  assert.match(adminUi,/data-reject-application/);
});
test('reviews record reviewer and timestamp and reject non-pending requests', () => {
  assert.match(migration,/if p_action is null or p_action not in \('approve','reject'\)/i);
  assert.match(migration,/reviewed_by\s*=\s*p_actor_user_id/);
  assert.match(migration,/reviewed_at\s*=\s*now\(\)/);
  assert.match(migration,/Only pending applications can be reviewed/);
});

test('approval migration defines each table and privileged function exactly once', () => {
  assert.equal((migration.match(/create table public\.restaurant_applications/gi) || []).length, 1);
  assert.equal((migration.match(/create or replace function/gi) || []).length, 3);
});
