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
  assert.match(migration,/alter table public\\.restaurant_applications enable row level security/i);
  assert.match(migration,/owners view their own restaurant applications[\\s\\S]*owner_user_id\\s*=\\s*\\(select auth\\.uid\\(\\)\\)/i);
  assert.match(migration,/revoke all on public\\.restaurant_applications from public, anon, authenticated/i);
  assert.match(migration,/grant select on public\\.restaurant_applications to authenticated, service_role/i);
});

test('direct restaurant table inserts remain revoked; creation uses a protected RPC', () => {
  assert.match(migration,/revoke insert on public\\.restaurants from public, anon, authenticated/i);
  assert.match(selfService,/create or replace function public\\.create_restaurant_from_approved_application/i);
  assert.match(selfService,/security definer[\\s\\S]*set search_path = ''/i);
  assert.match(selfService,/revoke all on function public\\.create_restaurant_from_approved_application[\\s\\S]*from public, anon/i);
  assert.match(selfService,/grant execute on function public\\.create_restaurant_from_approved_application[\\s\\S]*to authenticated/i);
});

test('self-service creation requires an authenticated owner and validates inputs', () => {
  assert.match(selfService,/v_user_id is null/i);
  assert.match(selfService,/p_name is null or length\\(trim\\(p_name\\)\\) not between 2 and 100/i);
  assert.match(selfService,/p_slug !~ '\\^\\[a-z0-9\\]/i);
  assert.match(selfService,/p_slug in \\('admin','api','auth','dashboard','login','signup','www','support','help'\\)/i);
  assert.match(selfService,/p_currency is null or p_currency not in/i);
  assert.match(selfService,/p_locale is null or p_locale not in/i);
  assert.match(selfService,/p_brand_primary is null[\\s\\S]*p_brand_accent is null/i);
  assert.match(service,/client\\.rpc\\('create_restaurant_from_approved_application'/);
  assert.doesNotMatch(service,/client\\.from\\('restaurants'\\)\\.insert/);
});

test('new restaurants are created as drafts and receive the existing automatic trial trigger', () => {
  assert.match(selfService,/owner_user_id, name, slug, description, template, currency, locale,[\\s\\S]*'draft'/i);
  const trialMigration = read('../supabase/migrations/20261215124200_automatic_seven_day_restaurant_trial.sql');
  assert.match(trialMigration,/create trigger restaurants_start_free_trial[\\s\\S]*after insert on public\\.restaurants/i);
  assert.match(trialMigration,/interval '7 days'/i);
});

test('owner dashboard offers direct creation without application approval', () => {
  assert.match(dashboard,/id="dashNew"[\\s\\S]*إنشاء موقع مطعم/);
  assert.match(dashboard,/id="dashCreateFirst"[\\s\\S]*إنشاء موقع المطعم/);
  assert.match(dashboard,/root\\.querySelector\\('#dashCreateFirst'\\)\\?\\.addEventListener\\('click',createForm\\)/);
  assert.match(dashboard,/name="name" required minlength="2" maxlength="100" value="\\$\\{esc\\(restaurantApplication\\?\\.business_name\\|\\|''\\)\\}" placeholder="اسم مطعمك"/);
  assert.match(dashboard,/بعد الدخول أنشئ موقع مطعمك مباشرة/);
  assert.doesNotMatch(dashboard,/يجب تقديم طلب إثبات نشاط مطعم والحصول على موافقة الإدارة أولاً/);
});

test('platform admin can still review legacy applications', () => {
  assert.match(migration,/private\\.platform_admins pa where pa\\.user_id\\s*=\\s*p_actor_user_id/i);
  assert.match(adminFunction,/approve_application/);
  assert.match(adminFunction,/platform_admin_review_restaurant_application/);
  assert.match(adminUi,/data-approve-application/);
  assert.match(adminUi,/data-reject-application/);
});
