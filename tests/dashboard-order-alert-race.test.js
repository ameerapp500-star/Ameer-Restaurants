import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('order alert requests are invalidated when polling is stopped or the active tab changes', async () => {
  const source = await readFile(new URL('../src/lib/dashboard-ui.js', import.meta.url), 'utf8');
  assert.match(source, /let orderAlertGeneration = 0/);
  assert.match(source, /const stopOrderAlerts = \(\) => \{[\s\S]*?orderAlertGeneration \+= 1;[\s\S]*?orderAlertPendingRestaurantId = null;/);
  assert.match(source, /const requestGeneration = orderAlertGeneration/);
  assert.match(source, /requestGeneration !== orderAlertGeneration \|\| activeRestaurant\?\.id !== restaurantId/);
});

test('a failed request from a previously selected restaurant cannot show a false offline warning', async () => {
  const source = await readFile(new URL('../src/lib/dashboard-ui.js', import.meta.url), 'utf8');
  const start = source.indexOf('async function refreshOrderAlerts');
  const end = source.indexOf('function startOrderAlerts', start);
  const refresh = source.slice(start, end);
  assert.match(refresh, /catch \(error\) \{[\s\S]*?requestGeneration === orderAlertGeneration && activeRestaurant\?\.id === restaurantId[\s\S]*?orderAlertsOffline = true/);
});

test('switching restaurants during an in-flight alert request immediately refreshes the latest selection', async () => {
  const source = await readFile(new URL('../src/lib/dashboard-ui.js', import.meta.url), 'utf8');
  const start = source.indexOf('async function refreshOrderAlerts');
  const end = source.indexOf('function startOrderAlerts', start);
  const refresh = source.slice(start, end);
  assert.match(refresh, /if \(orderAlertInFlight\) \{\s*orderAlertPendingRestaurantId = restaurantId;\s*return;/);
  assert.match(refresh, /const pendingRestaurantId = orderAlertPendingRestaurantId/);
  assert.match(refresh, /void refreshOrderAlerts\(pendingRestaurantId\)/);
});

test('stale order alert responses cannot overwrite the active restaurant order snapshot', async () => {
  const source = await readFile(new URL('../src/lib/dashboard-ui.js', import.meta.url), 'utf8');
  const start = source.indexOf('async function refreshOrderAlerts');
  const end = source.indexOf('function startOrderAlerts', start);
  const refresh = source.slice(start, end);
  const guard = refresh.indexOf('requestGeneration !== orderAlertGeneration');
  const mutation = refresh.indexOf('orders = latest');
  assert.ok(guard >= 0 && mutation > guard, 'stale response guard must precede order state mutation');
});
