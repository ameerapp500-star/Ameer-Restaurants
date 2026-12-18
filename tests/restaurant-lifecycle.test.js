import test from 'node:test';
import assert from 'node:assert/strict';
import { createRestaurant, setRestaurantPublished } from '../src/lib/restaurant-service.js';

const user = { id: 'owner-1' };

function createClient({ visibleCategories = [], availableItems = 0 } = {}) {
  const calls = [];
  return {
    calls,
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    async rpc(name, payload) {
      calls.push({ table: 'rpc', operation: name, payload, filters: [] });
      return { data: { id: '123e4567-e89b-42d3-a456-426614174010', owner_user_id: user.id, name: payload.p_name, status: 'draft', currency: payload.p_currency, locale: payload.p_locale, template: 'signature' }, error: null };
    },
    from(table) {
      const query = { table, operation: null, payload: null, filters: [] };
      const chain = {
        insert(payload) { query.operation = 'insert'; query.payload = payload; return chain; },
        update(payload) { query.operation = 'update'; query.payload = payload; return chain; },
        select() { return chain; },
        eq(key, value) { query.filters.push([key, value]); return chain; },
        async in(key, values) { query.filters.push([key, values]); return chain; },
        async single() {
          calls.push(query);
          return { data: { id: '123e4567-e89b-42d3-a456-426614174010', ...query.payload }, error: null };
        },
        async maybeSingle() {
          calls.push(query);
          return { data: { id: '123e4567-e89b-42d3-a456-426614174010', ...query.payload }, error: null };
        },
        then(resolve, reject) {
          calls.push(query);
          if (table === 'menu_categories') return Promise.resolve({ data: visibleCategories, error: null }).then(resolve, reject);
          if (table === 'menu_items') return Promise.resolve({ count: availableItems, error: null }).then(resolve, reject);
          return Promise.resolve({ data: null, error: null }).then(resolve, reject);
        }
      };
      return chain;
    }
  };
}

test('new restaurants are always created as private drafts with safe defaults and owner identity', async () => {
  const client = createClient();
  const restaurant = await createRestaurant(client, {
    name: '  مطعم النخيل  ',
    slug: 'nakheel',
    whatsapp: '+964 770 123 4567'
  });
  assert.equal(restaurant.name, 'مطعم النخيل');
  assert.equal(restaurant.status, 'draft');
  assert.equal(restaurant.owner_user_id, user.id);
  assert.equal(restaurant.currency, 'IQD');
  assert.equal(restaurant.locale, 'ar');
  assert.equal(restaurant.template, 'signature');
  assert.equal(client.calls.length, 1);
  assert.equal(client.calls[0].table, 'rpc');
  assert.equal(client.calls[0].operation, 'create_restaurant_from_approved_application');
  assert.equal(client.calls[0].payload.p_name, 'مطعم النخيل');
  assert.equal(client.calls[0].payload.p_slug, 'nakheel');
});

test('invalid restaurant currency is rejected before creating any database record', async () => {
  const client = createClient();
  await assert.rejects(createRestaurant(client, { name: 'مطعم النخيل', slug: 'nakheel', currency: 'XYZ' }), /العملة المختارة غير مدعومة/);
  assert.equal(client.calls.length, 0);
});

test('publishing is blocked when no visible category exists', async () => {
  const client = createClient();
  await assert.rejects(setRestaurantPublished(client, '123e4567-e89b-42d3-a456-426614174010', true), /أضف قسماً ظاهراً/);
  assert.equal(client.calls.some(call => call.table === 'restaurants' && call.operation === 'update'), false);
});

test('publishing is blocked when visible categories contain no available meals', async () => {
  const client = createClient({ visibleCategories: [{ id: '123e4567-e89b-42d3-a456-426614174011' }], availableItems: 0 });
  await assert.rejects(setRestaurantPublished(client, '123e4567-e89b-42d3-a456-426614174010', true), /أضف وجبة متاحة/);
  assert.equal(client.calls.some(call => call.table === 'restaurants' && call.operation === 'update'), false);
});

test('publishing requires an available meal inside a visible category before changing status', async () => {
  const client = createClient({ visibleCategories: [{ id: '123e4567-e89b-42d3-a456-426614174011' }], availableItems: 1 });
  const restaurant = await setRestaurantPublished(client, '123e4567-e89b-42d3-a456-426614174010', true);
  const update = client.calls.find(call => call.table === 'restaurants' && call.operation === 'update');
  assert.equal(restaurant.status, 'published');
  assert.deepEqual(update.payload, { status: 'published' });
  assert.deepEqual(update.filters, [['id', '123e4567-e89b-42d3-a456-426614174010']]);
});

test('unpublishing returns the restaurant to draft without requiring visible menu items', async () => {
  const client = createClient();
  const restaurant = await setRestaurantPublished(client, '123e4567-e89b-42d3-a456-426614174010', false);
  assert.equal(restaurant.status, 'draft');
  assert.deepEqual(client.calls, [{
    table: 'restaurants',
    operation: 'update',
    payload: { status: 'draft' },
    filters: [['id', '123e4567-e89b-42d3-a456-426614174010']]
  }]);
});
