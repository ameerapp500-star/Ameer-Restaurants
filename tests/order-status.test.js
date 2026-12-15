import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidOrderStatusTransition, updateRestaurantOrderStatus } from '../src/lib/restaurant-service.js';

const allowed = [
  ['new', 'confirmed'],
  ['new', 'cancelled'],
  ['confirmed', 'preparing'],
  ['confirmed', 'cancelled'],
  ['preparing', 'ready'],
  ['preparing', 'cancelled'],
  ['ready', 'completed'],
  ['ready', 'cancelled']
];

test('allows only the forward order lifecycle and cancellation', () => {
  for (const [from, to] of allowed) assert.equal(isValidOrderStatusTransition(from, to), true, from + ' -> ' + to);
});

test('rejects skipped, reversed and terminal order status transitions', () => {
  const rejected = [
    ['new', 'preparing'],
    ['new', 'ready'],
    ['confirmed', 'completed'],
    ['preparing', 'confirmed'],
    ['ready', 'preparing'],
    ['completed', 'cancelled'],
    ['cancelled', 'confirmed'],
    ['unknown', 'new'],
    ['new', 'unknown']
  ];
  for (const [from, to] of rejected) assert.equal(isValidOrderStatusTransition(from, to), false, from + ' -> ' + to);
});

test('rejects invalid transitions before making a database request', async () => {
  let writes = 0;
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'manager-1' } }, error: null }) },
    from() { writes++; throw new Error('unexpected database write'); }
  };
  await assert.rejects(
    updateRestaurantOrderStatus(client, 'restaurant-1', 'order-1', 'completed', 'new'),
    /انتقال حالة الطلب/
  );
  assert.equal(writes, 0);
});

test('updates only the restaurant order still in the expected previous state', async () => {
  const calls = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'manager-1' } }, error: null }) },
    from(table) {
      const chain = {
        update(payload) { calls.push({ table, payload, filters: [] }); return chain; },
        eq(key, value) { calls.at(-1).filters.push([key, value]); return chain; },
        select() { return chain; },
        async single() { return { data: { id: 'order-1', status: 'confirmed' }, error: null }; }
      };
      return chain;
    }
  };
  const result = await updateRestaurantOrderStatus(client, 'restaurant-1', 'order-1', 'confirmed', 'new');
  assert.equal(result.status, 'confirmed');
  assert.deepEqual(calls[0], {
    table: 'orders',
    payload: { status: 'confirmed' },
    filters: [
      ['restaurant_id', 'restaurant-1'],
      ['id', 'order-1'],
      ['status', 'new']
    ]
  });
});
