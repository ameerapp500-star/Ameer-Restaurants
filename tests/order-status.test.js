import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidOrderStatusTransition, updateRestaurantOrderStatus } from '../src/lib/restaurant-service.js';

const statuses = ['new', 'confirmed', 'preparing', 'ready', 'completed', 'cancelled'];

test('allows correcting an order to any other recognized status', () => {
  for (const from of statuses) {
    for (const to of statuses) {
      assert.equal(isValidOrderStatusTransition(from, to), from !== to, from + ' -> ' + to);
    }
  }
});

test('rejects unknown and unchanged order statuses', () => {
  for (const [from, to] of [
    ['unknown', 'new'],
    ['new', 'unknown'],
    ['unknown', 'unknown'],
    ['new', 'new']
  ]) {
    assert.equal(isValidOrderStatusTransition(from, to), false, from + ' -> ' + to);
  }
});

test('rejects invalid statuses before making a database request', async () => {
  let writes = 0;
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'manager-1' } }, error: null }) },
    from() { writes++; throw new Error('unexpected database write'); }
  };
  await assert.rejects(
    updateRestaurantOrderStatus(client, 'restaurant-1', 'order-1', 'unknown', 'new'),
    /انتقال حالة الطلب/
  );
  assert.equal(writes, 0);
});

test('allows correcting completed orders back to ready and then cancelled', async () => {
  const calls = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'manager-1' } }, error: null }) },
    from(table) {
      const chain = {
        update(payload) { calls.push({ table, payload, filters: [] }); return chain; },
        eq(key, value) { calls.at(-1).filters.push([key, value]); return chain; },
        select() { return chain; },
        async maybeSingle() { return { data: { id: 'order-1', status: calls.at(-1).payload.status }, error: null }; }
      };
      return chain;
    }
  };
  const ready = await updateRestaurantOrderStatus(client, 'restaurant-1', 'order-1', 'ready', 'completed');
  const cancelled = await updateRestaurantOrderStatus(client, 'restaurant-1', 'order-1', 'cancelled', 'ready');
  assert.equal(ready.status, 'ready');
  assert.equal(cancelled.status, 'cancelled');
  assert.deepEqual(calls.map(call => call.filters.at(-1)), [['status', 'completed'], ['status', 'ready']]);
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
        async maybeSingle() { return { data: { id: 'order-1', status: 'confirmed' }, error: null }; }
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

test('reports a concurrent status change clearly when the expected previous state no longer matches', async () => {
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'manager-1' } }, error: null }) },
    from() {
      const chain = {
        update() { return chain; },
        eq() { return chain; },
        select() { return chain; },
        async maybeSingle() { return { data: null, error: null }; }
      };
      return chain;
    }
  };
  await assert.rejects(
    updateRestaurantOrderStatus(client, 'restaurant-1', 'order-1', 'ready', 'preparing'),
    /حالة الطلب تغيّرت من مستخدم آخر/
  );
});


test('rejects a database confirmation for a different order or status', async () => {
  for (const data of [
    { id: 'different-order', status: 'ready' },
    { id: 'order-1', status: 'completed' },
    { id: 'order-1', status: 'ready', restaurant_id: 'different-restaurant' }
  ]) {
    const client = {
      auth: { getUser: async () => ({ data: { user: { id: 'manager-1' } }, error: null }) },
      from() {
        const chain = {
          update() { return chain; },
          eq() { return chain; },
          select() { return chain; },
          async maybeSingle() { return { data, error: null }; }
        };
        return chain;
      }
    };
    await assert.rejects(
      updateRestaurantOrderStatus(client, 'restaurant-1', 'order-1', 'ready', 'preparing'),
      /تأكيد مطابق/
    );
  }
});

test('accepts only a matching order status confirmation from the selected tenant', async () => {
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'manager-1' } }, error: null }) },
    from() {
      const chain = {
        update() { return chain; },
        eq() { return chain; },
        select() { return chain; },
        async maybeSingle() { return { data: { id: 'order-1', restaurant_id: 'restaurant-1', status: 'ready' }, error: null }; }
      };
      return chain;
    }
  };
  const result = await updateRestaurantOrderStatus(client, 'restaurant-1', 'order-1', 'ready', 'preparing');
  assert.equal(result.id, 'order-1');
  assert.equal(result.status, 'ready');
});
