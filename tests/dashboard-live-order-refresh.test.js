import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/lib/dashboard-ui.js', import.meta.url), 'utf8');

test('background alert polling refreshes the visible orders list when a new order or status change arrives', () => {
  const start = source.indexOf('function refreshVisibleOrdersIfNeeded');
  const end = source.indexOf('async function refreshOrderAlerts', start);
  const helper = source.slice(start, end);
  assert.match(helper, /data-tab="orders"/);
  assert.match(helper, /tab\?\.classList\.contains\('active'\)/);
  assert.match(helper, /content\.innerHTML = ordersView\(\)/);
  assert.match(helper, /bindOrders\(\)/);
});

test('initial restaurant snapshots also refresh the orders view without emitting a false new-order notification', () => {
  const start = source.indexOf('async function refreshOrderAlerts');
  const end = source.indexOf('function startOrderAlerts', start);
  const refresh = source.slice(start, end);
  assert.match(refresh, /orderSnapshotRestaurantId !== restaurantId[\s\S]*?orders = latest;[\s\S]*?refreshVisibleOrdersIfNeeded\(\);[\s\S]*?return;/);
});

test('alert polling refreshes the visible order cards after consuming a changed snapshot', () => {
  const start = source.indexOf('async function refreshOrderAlerts');
  const end = source.indexOf('function startOrderAlerts', start);
  const refresh = source.slice(start, end);
  assert.match(refresh, /orderStatusSnapshot = changes\.snapshot;[\s\S]*?if \(changes\.updates\.length\) refreshVisibleOrdersIfNeeded\(\)/);
});

test('switching restaurant alert polling clears the previous offline state', () => {
  const start = source.indexOf('function startOrderAlerts');
  const end = source.indexOf('function bindOrders', start);
  assert.match(source.slice(start, end), /const restaurantId = activeRestaurant\.id;\s*orderAlertsOffline = false;/);
});
