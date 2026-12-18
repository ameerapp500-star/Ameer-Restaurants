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


test('dashboard mobile controls meet comfortable touch sizing and prevent small-input zoom', () => {
  const css = source.replace("import './dashboard.css';", '');
  assert.ok(css.length >= 0);
  return readFile(new URL('../src/lib/dashboard.css', import.meta.url), 'utf8').then(styles => {
    assert.match(styles, /@media\(max-width:560px\)[\s\S]*?\.dash-tabs button\{min-height:44px/);
    assert.match(styles, /\.dash-order select\{width:100%;min-height:44px;font-size:16px\}/);
    assert.match(styles, /\.dash-auth input,[\s\S]*?font-size:16px/);
    assert.match(styles, /\.dash-primary,.dash-quiet,.dash-link\{min-height:44px\}/);
  });
});


test('background order polling shows a persistent error when the network is unavailable in the orders tab', () => {
  const start = source.indexOf('function bindOrders');
  const end = source.indexOf('function bindMenu', start);
  const polling = source.slice(start, end);
  assert.match(polling, /if \(!orderAlertsOffline\) status\('تعذر الاتصال لتحديث الطلبات تلقائياً[\s\S]*?\{ duration: 0 \}\)/);
  assert.match(polling, /orderAlertsOffline = true/);
});

test('successful background polling clears the offline state and reports recovery even when there are no order changes', () => {
  const start = source.indexOf('function bindOrders');
  const end = source.indexOf('function bindMenu', start);
  const polling = source.slice(start, end);
  assert.match(polling, /const recoveredConnection = orderAlertsOffline;\s*orderAlertsOffline = false/);
  assert.match(polling, /else if \(recoveredConnection\) \{\s*status\('عاد الاتصال بالإنترنت، وتحديث الطلبات يعمل الآن\.'/);
});

test('stale order polling failures cannot overwrite the active restaurant or a newer refresh status', () => {
  const start = source.indexOf('function bindOrders');
  const end = source.indexOf('function bindMenu', start);
  const polling = source.slice(start, end);
  assert.match(polling, /requestSequence === ordersRefreshSequence && activeRestaurant\?\.id === restaurantId && root\.querySelector\('#dashRefreshOrders'\)/);
});


test('owners and managers use one shared background poller instead of a second orders-tab interval', () => {
  const start = source.indexOf('function bindOrders');
  const end = source.indexOf('function bindMenu', start);
  const polling = source.slice(start, end);
  assert.match(polling, /if \(!\['owner','manager'\]\.includes\(activeRole\)\) \{\s*ordersPollTimer = window\.setInterval/);
  assert.match(polling, /if \(!\['owner','manager'\]\.includes\(activeRole\) && ordersPollTimer === null/);
});

test('owners and managers keep the shared order alert poller running while the orders tab is active', () => {
  const start = source.indexOf("root.querySelectorAll('[data-tab]')");
  const end = source.indexOf("    }));\n    bindProfile();", start);
  const handler = source.slice(start, end);
  assert.match(handler, /button\.dataset\.tab === 'orders'[\s\S]*?bindOrders\(\)/);
  assert.match(handler, /if \(isCurrent\(\)\) startOrderAlerts\(\);/);
  assert.doesNotMatch(handler, /button\.dataset\.tab !== 'orders' && isCurrent\(\)\) startOrderAlerts/);
});
