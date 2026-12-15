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


test('rejects non-string asset identifiers without coercion', async () => {
  let invoked = false;
  const client = {
    functions: { invoke: async () => { invoked = true; return { data: {}, error: null }; } },
    from() { invoked = true; throw new Error('unexpected database access'); },
    storage: { from() { invoked = true; throw new Error('unexpected storage access'); } }
  };
  for (const restaurantIdValue of [123, {}, [restaurantId], null]) {
    await assert.rejects(uploadRestaurantAsset(client, {
      restaurantId: restaurantIdValue, kind: 'logo',
      file: new Blob(['x'], { type: 'image/png' })
    }), /معرّف المطعم/);
  }
  await assert.rejects(removeRestaurantAsset(client, {
    restaurantId, kind: 'menu-item', menuItemId: 123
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

function uploadClient(path = `${restaurantId}/logo/123e4567-e89b-42d3-a456-426614174003.webp`) {
  const calls = [];
  return {
    calls,
    functions: {
      async invoke(name, options) {
        calls.push({ name, options });
        return { data: { path, content_type: 'image/webp' }, error: null };
      }
    }
  };
}

test('rejects image uploads with unsupported MIME types or mismatched file signatures', async () => {
  const client = uploadClient();
  await assert.rejects(
    uploadRestaurantAsset(client, {
      restaurantId, kind: 'logo', file: new Blob(['not an image'], { type: 'text/html' })
    }),
    /JPG أو PNG أو WebP/
  );
  await assert.rejects(
    uploadRestaurantAsset(client, {
      restaurantId, kind: 'logo', file: new Blob(['not png data'], { type: 'image/png' })
    }),
    /لا يطابق نوع الصورة/
  );
  assert.equal(client.calls.length, 0);
});

test('rejects empty and over-limit image uploads before invoking the processor', async () => {
  const client = uploadClient();
  await assert.rejects(
    uploadRestaurantAsset(client, {
      restaurantId, kind: 'logo', file: new Blob([], { type: 'image/png' })
    }),
    /حجم الصورة/
  );
  await assert.rejects(
    uploadRestaurantAsset(client, {
      restaurantId, kind: 'logo', file: new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: 'image/png' })
    }),
    /حجم الصورة/
  );
  assert.equal(client.calls.length, 0);
});

test('forwards a PNG with a matching signature to the authenticated image processor', async () => {
  const client = uploadClient();
  const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const path = await uploadRestaurantAsset(client, {
    restaurantId, kind: 'logo', file: new Blob([pngHeader], { type: 'image/png' })
  });
  assert.equal(path, `${restaurantId}/logo/123e4567-e89b-42d3-a456-426614174003.webp`);
  assert.equal(client.calls.length, 1);
  assert.equal(client.calls[0].name, 'process-restaurant-image');
  assert.equal(client.calls[0].options.body instanceof FormData, true);
});

test('rejects a processed image path belonging to another restaurant', async () => {
  const foreignPath = `${otherRestaurantId}/logo/123e4567-e89b-42d3-a456-426614174003.webp`;
  const client = uploadClient(foreignPath);
  const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  await assert.rejects(
    uploadRestaurantAsset(client, {
      restaurantId, kind: 'logo', file: new Blob([pngHeader], { type: 'image/png' })
    }),
    /لا يطابق المطعم/
  );
});

test('rejects a processed image path in the wrong asset folder or with an invalid filename', async () => {
  const wrongFolder = uploadClient(`${restaurantId}/cover/123e4567-e89b-42d3-a456-426614174003.webp`);
  const badFilename = uploadClient(`${restaurantId}/logo/not-a-uuid.webp`);
  const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const client of [wrongFolder, badFilename]) {
    await assert.rejects(
      uploadRestaurantAsset(client, {
        restaurantId, kind: 'logo', file: new Blob([pngHeader], { type: 'image/png' })
      }),
      /لا يطابق المطعم/
    );
  }
});
