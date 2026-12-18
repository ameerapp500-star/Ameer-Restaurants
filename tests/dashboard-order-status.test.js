import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/lib/dashboard-ui.js', import.meta.url), 'utf8');

test('order status changes use the confirmed row without a second fallible list request', () => {
  const start = source.indexOf("root.querySelectorAll('[data-order-status]')");
  const end = source.indexOf('// Orders are polled while this tab is open', start);
  const handler = source.slice(start, end);
  assert.match(handler, /const updatedOrder = await updateRestaurantOrderStatus/);
  assert.match(handler, /orders = orders\.map\(order => order\.id === updatedOrder\.id \? \{ \.\.\.order, \.\.\.updatedOrder \} : order\)/);
  assert.doesNotMatch(handler, /await listRestaurantOrders\(client, restaurantId\)/);
});

test('stale order status failures do not notify the newly selected restaurant', () => {
  const start = source.indexOf("root.querySelectorAll('[data-order-status]')");
  const end = source.indexOf('// Orders are polled while this tab is open', start);
  const handler = source.slice(start, end);
  assert.match(handler, /if \(activeRestaurant\?\.id === restaurantId && root\.querySelector\('#dashRefreshOrders'\)\) \{\s*status\('تعذر تحديث حالة الطلب:/);
});

test('order status polling restarts only for the same active restaurant and orders view', () => {
  const start = source.indexOf("root.querySelectorAll('[data-order-status]')");
  const end = source.indexOf('// Orders are polled while this tab is open', start);
  const handler = source.slice(start, end);
  assert.match(handler, /!\['owner','manager'\]\.includes\(activeRole\) && ordersPollTimer === null && activeRestaurant\?\.id === restaurantId && root\.querySelector\('#dashRefreshOrders'\)/);
});

test('completed and cancelled orders keep the status selector enabled for owner corrections', () => {
  const start = source.indexOf('const ordersView = () =>');
  const end = source.indexOf('function bindEditor()', start);
  const view = source.slice(start, end);
  const selector = view.match(/<select data-order-status=\"\$\{order\.id\}\"[^>]*>/)?.[0] || '';
  assert.ok(selector, 'order status selector should render');
  assert.doesNotMatch(selector, /\sdisabled(?:\s|>)/);
  assert.match(view, /\['completed','مكتمل'\],\['cancelled','ملغي'\]/);
});
