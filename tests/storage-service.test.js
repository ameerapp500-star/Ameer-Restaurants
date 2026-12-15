import test from 'node:test';
import assert from 'node:assert/strict';
import { removeRestaurantAsset, uploadRestaurantAsset } from '../src/lib/storage-service.js';

const restaurantId = '123e4567-e89b-42d3-a456-426614174000';
const otherRestaurantId = '123e4567-e89b-42d3-b456-426614174001';
const menuItemId = '123e4567-e89b-42d3-a456-426614174002';

function removalClient(path, storageError = null) {
  const calls = [];
  return {
    calls,
    from(table) {
      const query = { table, filters: [] };
      const chain = {
        select(columns) { query.select = columns; return chain; },
        update(payload) { query.operation = 'update'; query.payload = payload; return chain; },
        eq(column, value) { query.filters.push([column, value]); return chain; },
        is(column, value) { query.filters.push([column, value]); return chain; },
        async maybeSingle() {
          calls.push({ ...query });
          if (!query.operation) return { data: { [query.select]: path }, error: null };
          return { data: { id: restaurantId }, error: null };
        }
      };
      return chain;
    },
    storage: { from(bucket) { return { async remove(paths) { calls.push({ bucket, paths }); return { error: storageError }; } }; } }
  };
}

test('rejects malformed and mismatched asset targets before any network call', async () => {
  let invoked = false;
  const client = {
    functions: { invoke: async () => { invoked = true; return { data: {}, error: null }; } },
    from() { invoked = true; throw new Error('unexpected database access'); },
    storage: { from() { invoked = true; throw new Error('unexpected storage access'); } }
  };
  await assert.rejects(uploadRestaurantAsset(client, {
    restaurantId: 'not-a-uuid', kind: 'logo', file: new Blob(['x'], { type: 'image/png' })
  }), /معرّف المطعم/);
  await assert.rejects(uploadRestaurantAsset(client, {
    restaurantId, kind: 'logo', menuItemId, file: new Blob(['x'], { type: 'image/png' })
  }), /الشعار أو الغلاف/);
  await assert.rejects(removeRestaurantAsset(client, {
    restaurantId, kind: 'menu-item', menuItemId: 'bad-id'
  }), /احفظ الوجبة/);
  assert.equal(invoked, false);
});

test('refuses to clear or delete an asset path belonging to another restaurant', async () => {
  const client = removalClient(`${otherRestaurantId}/logo/123e4567-e89b-42d3-a456-426614174003.webp`);
  await assert.rejects(removeRestaurantAsset(client, { restaurantId, kind: 'logo' }), /لا يطابق المطعم/);
  assert.equal(client.calls.length, 1);
});

test('clears the owned image pointer before deleting the matching storage object', async () => {
  const path = `${restaurantId}/logo/123e4567-e89b-42d3-a456-426614174003.webp`;
  const client = removalClient(path);
  await removeRestaurantAsset(client, { restaurantId, kind: 'logo' });
  assert.equal(client.calls.length, 3);
  assert.deepEqual(client.calls[1].payload, { logo_path: null });
  assert.ok(client.calls[1].filters.some(([column, value]) => column === 'logo_path' && value === path));
  assert.deepEqual(client.calls[2], { bucket: 'restaurant-assets', paths: [path] });
});


test('scopes menu image lookup to the selected restaurant before refusing a foreign path', async () => {
  const foreignPath = `${otherRestaurantId}/items/${menuItemId}/123e4567-e89b-42d3-a456-426614174003.webp`;
  const client = removalClient(foreignPath);
  await assert.rejects(
    removeRestaurantAsset(client, { restaurantId, kind: 'menu-item', menuItemId }),
    /لا يطابق المطعم/
  );
  assert.deepEqual(client.calls[0].filters, [
    ['id', menuItemId],
    ['restaurant_id', restaurantId]
  ]);
  assert.equal(client.calls.length, 1);
});


test('restores the database image pointer when storage deletion fails', async () => {
  const path = `${restaurantId}/logo/123e4567-e89b-42d3-a456-426614174003.webp`;
  const client = removalClient(path, { message: 'storage unavailable' });
  await assert.rejects(
    removeRestaurantAsset(client, { restaurantId, kind: 'logo' }),
    /storage unavailable/
  );
  assert.equal(client.calls.length, 4);
  assert.deepEqual(client.calls[3].payload, { logo_path: path });
  assert.deepEqual(client.calls[3].filters, [
    ['id', restaurantId],
    ['logo_path', null]
  ]);
});

test('does not delete a storage object when its database pointer changed before compare-and-swap', async () => {
  const path = `${restaurantId}/logo/123e4567-e89b-42d3-a456-426614174003.webp`;
  const calls = [];
  const client = {
    from(table) {
      const query = { table, filters: [] };
      const chain = {
        select(columns) { query.select = columns; return chain; },
        update(payload) { query.operation = 'update'; query.payload = payload; return chain; },
        eq(column, value) { query.filters.push([column, value]); return chain; },
        is(column, value) { query.filters.push([column, value]); return chain; },
        async maybeSingle() {
          calls.push({ ...query });
          if (!query.operation) return { data: { [query.select]: path }, error: null };
          // Simulate another upload replacing the image after the initial read.
          return { data: null, error: null };
        }
      };
      return chain;
    },
    storage: {
      from(bucket) {
        return { async remove(paths) { calls.push({ bucket, paths }); return { error: null }; } };
      }
    }
  };

  await assert.rejects(
    removeRestaurantAsset(client, { restaurantId, kind: 'logo' }),
    /تغيرت الصورة أثناء الحذف/
  );
  assert.equal(calls.length, 2);
  assert.equal(calls.some(call => call.bucket === 'restaurant-assets'), false);
});
