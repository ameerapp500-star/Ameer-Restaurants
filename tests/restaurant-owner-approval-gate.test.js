import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const migration = read('../supabase/migrations/20261216180000_restaurant_owner_application_gate.sql');
const selfService = read('../supabase/migrations/20261217100000_restore_self_service_restaurant_creation.sql');
const service = read('../src/lib/restaurant-service.js');
const dashboard = read('../src/lib/dashboard-ui.js');
const adminUi = read('../src/lib/platform-admin-ui.js');
const adminFunction = read('../supabase/functions/platform-admin/index.ts');

test('legacy application records remain protected and owner-readable', () => {
  assert.ok(migration.includes('alter table public.restaurant_applications enable row level security'));
  assert.ok(migration.includes('revoke all on public.restaurant_applications from public, anon, authenticated'));
  assert.ok(migration.includes('grant select on public.restaurant_applications to authenticated, service_role'));
});

test('direct restaurant inserts remain revoked and creation uses a protected RPC', () => {
  assert.ok(migration.includes('revoke insert on public.restaurants from public, anon, authenticated'));
  assert.match(selfService, /create or replace function public\.create_restaurant_from_approved_application/i);
  assert.match(selfService, /security definer[\s\S]*set search_path = ''/i);
  assert.match(selfService, /revoke all on function public\.create_restaurant_from_approved_application[\s\S]*from public, anon/i);
  assert.match(selfService, /grant execute on function public\.create_restaurant_from_approved_application[\s\S]*to authenticated/i);
});

test('self-service creation authenticates owner and validates inputs', () => {
  assert.match(selfService, /v_user_id is null/i);
  assert.match(selfService, /p_name is null or length\(trim\(p_name\)\) not between 2 and 100/i);
  assert.match(selfService, /p_slug !~ '\^\[a-z0-9\]/i);
  assert.ok(selfService.includes("p_slug in ('admin','api','auth','dashboard','login','signup','www','support','help')"));
  assert.match(selfService, /p_currency is null or p_currency not in/i);
  assert.match(selfService, /p_locale is null or p_locale not in/i);
  assert.match(service, /client\.rpc\('create_restaurant_from_approved_application'/);
  assert.doesNotMatch(service, /client\.from\('restaurants'\)\.insert/);
});

test('new restaurants are drafts and existing trigger starts seven-day trial', () => {
  assert.match(selfService, /owner_user_id, name, slug, description, template, currency, locale,[\s\S]*'draft'/i);
  const trialMigration = read('../supabase/migrations/20261215124200_automatic_seven_day_restaurant_trial.sql');
  assert.match(trialMigration, /create trigger restaurants_start_free_trial[\s\S]*after insert on public\.restaurants/i);
  assert.match(trialMigration, /interval '7 days'/i);
});

test('owner dashboard offers direct creation without application approval', () => {
  assert.ok(dashboard.includes('id="dashNew"'));
  assert.ok(dashboard.includes('id="dashCreateFirst"'));
  assert.match(dashboard, /dashCreateFirst[\s\S]*addEventListener\('click',createForm\)/);
  assert.ok(dashboard.includes('placeholder="اسم مطعمك"'));
  assert.ok(dashboard.includes('بعد الدخول أنشئ موقع مطعمك مباشرة'));
  assert.doesNotMatch(dashboard, /يجب تقديم طلب إثبات نشاط مطعم والحصول على موافقة الإدارة أولاً/);
});

test('platform admin can still review legacy applications', () => {
  assert.match(migration, /private\.platform_admins pa where pa\.user_id\s*=\s*p_actor_user_id/i);
  assert.ok(adminFunction.includes('approve_application'));
  assert.ok(adminFunction.includes('platform_admin_review_restaurant_application'));
  assert.ok(adminUi.includes('data-approve-application'));
  assert.ok(adminUi.includes('data-reject-application'));
});
