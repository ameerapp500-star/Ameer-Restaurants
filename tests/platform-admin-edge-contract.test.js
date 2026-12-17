import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [ui, edge] = await Promise.all([
  readFile(new URL('../src/lib/platform-admin-ui.js', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/functions/platform-admin/index.ts', import.meta.url), 'utf8')
]);

test('platform admin GET response matches the dashboard data contract', () => {
  for (const field of ['stats', 'restaurants', 'audit', 'applications']) {
    assert.match(ui, new RegExp('overview\\.' + field));
    assert.match(edge, new RegExp(field + '\\s*:'));
  }
  assert.ok(edge.includes('db.from("restaurants")'));
  assert.ok(edge.includes('db.from("orders")'));
  assert.ok(edge.includes('db.rpc("platform_admin_recent_audit")'));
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
