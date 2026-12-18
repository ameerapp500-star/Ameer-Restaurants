import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [ui, edge] = await Promise.all([
  readFile(new URL('../src/lib/platform-admin-ui.js', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/functions/platform-admin/index.ts', import.meta.url), 'utf8')
]);

test('platform admin GET response matches the dashboard data contract', () => {
  for (const field of ['stats', 'restaurants', 'audit', 'applications', 'usage']) {
    assert.match(ui, new RegExp('overview\\.' + field));
    assert.match(edge, new RegExp(field + '\\s*:'));
  }
  assert.ok(edge.includes('db.from("restaurants")'));
  assert.ok(edge.includes('db.from("orders")'));
  assert.ok(edge.includes('db.rpc("platform_admin_recent_audit")'));
  assert.ok(edge.includes('db.rpc("platform_admin_usage_snapshot")'));
});

test('platform admin status controls are implemented by the Edge Function', () => {
  assert.ok(ui.includes("changeStatus(button.dataset.suspend, 'suspend')"));
  assert.ok(ui.includes("changeStatus(button.dataset.restore, 'restore')"));
  assert.ok(edge.includes('body.action === "suspend"'));
  assert.ok(edge.includes('body.action === "restore"'));
  assert.match(edge, /platform_admin_set_restaurant_status/);
});

test('service-role access is created only after the user is verified as platform admin', () => {
  const adminCheck = edge.indexOf('rpc("is_current_platform_admin")');
  const serviceClient = edge.indexOf('createClient(url, serviceKey');
  assert.ok(adminCheck >= 0, 'platform-admin RPC check must exist');
  assert.ok(serviceClient > adminCheck, 'service-role client must be created after the admin check');
  assert.match(edge, /if \(adminCheckError\)/);
  assert.match(edge, /if \(isAdmin !== true\)/);
});

test('admin request body is bounded and rejects undocumented fields', () => {
  assert.ok(edge.includes("readBoundedBody(request, 16384)"));
  assert.ok(edge.includes("Object.keys(body).some"));
  assert.match(edge, /application_id/);
  assert.match(edge, /restaurant_id/);
});


test('platform usage SQL snapshot is restricted to the service role', async () => {
  const migration = await readFile(new URL('../supabase/migrations/20261218120000_platform_usage_snapshot.sql', import.meta.url), 'utf8');
  assert.match(migration, /pg_database_size/);
  assert.match(migration, /storage\.objects/);
  assert.match(migration, /per_restaurant/i);
  assert.match(migration, /restaurant_members/);
  assert.match(migration, /alter table private\.order_rate_limits enable row level security/i);
  assert.match(migration, /alter table private\.restaurant_staff_invitations enable row level security/i);
  assert.match(migration, /revoke all on function public\.platform_admin_usage_snapshot\(\) from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.platform_admin_usage_snapshot\(\) to service_role/i);
});
