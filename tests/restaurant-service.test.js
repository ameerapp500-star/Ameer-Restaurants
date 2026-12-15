import test from 'node:test';
import assert from 'node:assert/strict';
import { saveMenuCategory } from '../src/lib/restaurant-service.js';

function categoryClient() {
  const calls = [];
  return {
    calls,
    auth: { getUser: async () => ({ data: { user: { id: 'owner-1' } }, error: null }) },
    async rpc(name, args) { calls.push({ rpc: name, args }); return { data: true, error: null }; },
    from(table) {
      const query = { table, payload: null, filters: [] };
      const chain = {
        insert(payload) { query.operation = 'insert'; query.payload = payload; return chain; },
        update(payload) { query.operation = 'update'; query.payload = payload; return chain; },
        eq(column, value) { query.filters.push([column, value]); return chain; },
        select() { return chain; },
        async single() {
          calls.push(query);
          return { data: { id: 'category-1', ...query.payload }, error: null };
        }
      };
      return chain;
    }
  };
}

test('creates a menu category with description, visibility and ordering', async () => {
  const client = categoryClient();
  const result = await saveMenuCategory(client, 'restaurant-1', {
    name: 'المشويات',
    description: 'أطباق مشوية طازجة',
    sort_order: 3,
    is_visible: false
  });
  assert.equal(result.name, 'المشويات');
  assert.deepEqual(client.calls[0].payload, {
    restaurant_id: 'restaurant-1',
    name: 'المشويات',
    description: 'أطباق مشوية طازجة',
    sort_order: 3,
    is_visible: false
  });
  assert.equal(client.calls[0].operation, 'insert');
});

test('updates only the selected restaurant category and preserves visibility settings', async () => {
  const client = categoryClient();
  await saveMenuCategory(client, 'restaurant-1', {
    id: 'category-1',
    name: 'المقبلات',
    description: 'القائمة الباردة',
    sort_order: 7,
    is_visible: true
  });
  assert.equal(client.calls[0].operation, 'update');
  assert.deepEqual(client.calls[0].filters, [
    ['id', 'category-1'],
    ['restaurant_id', 'restaurant-1']
  ]);
  assert.equal(client.calls[0].payload.is_visible, true);
  assert.equal(client.calls[0].payload.sort_order, 7);
});

test('rejects empty category names before writing', async () => {
  const client = categoryClient();
  await assert.rejects(
    saveMenuCategory(client, 'restaurant-1', { name: '   ' }),
    /اسم القسم/
  );
  assert.equal(client.calls.length, 0);
});


test('deletes only an empty category through the guarded tenant RPC', async () => {
  const client = categoryClient();
  const { deleteMenuCategory } = await import('../src/lib/restaurant-service.js');
  assert.equal(await deleteMenuCategory(client, 'restaurant-1', 'category-1'), true);
  assert.deepEqual(client.calls[0], {
    rpc: 'delete_empty_menu_category',
    args: { p_restaurant_id: 'restaurant-1', p_category_id: 'category-1' }
  });
});
