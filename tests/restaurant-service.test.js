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
          return { data: { id: '123e4567-e89b-42d3-a456-426614174011', ...query.payload }, error: null };
        }
      };
      return chain;
    }
  };
}

test('creates a menu category with description, visibility and ordering', async () => {
  const client = categoryClient();
  const result = await saveMenuCategory(client, '123e4567-e89b-42d3-a456-426614174010', {
    name: 'المشويات',
    description: 'أطباق مشوية طازجة',
    sort_order: 3,
    is_visible: false
  });
  assert.equal(result.name, 'المشويات');
  assert.deepEqual(client.calls[0].payload, {
    restaurant_id: '123e4567-e89b-42d3-a456-426614174010',
    name: 'المشويات',
    description: 'أطباق مشوية طازجة',
    sort_order: 3,
    is_visible: false
  });
  assert.equal(client.calls[0].operation, 'insert');
});

test('updates only the selected restaurant category and preserves visibility settings', async () => {
  const client = categoryClient();
  await saveMenuCategory(client, '123e4567-e89b-42d3-a456-426614174010', {
    id: '123e4567-e89b-42d3-a456-426614174011',
    name: 'المقبلات',
    description: 'القائمة الباردة',
    sort_order: 7,
    is_visible: true
  });
  assert.equal(client.calls[0].operation, 'update');
  assert.deepEqual(client.calls[0].filters, [
    ['id', '123e4567-e89b-42d3-a456-426614174011'],
    ['restaurant_id', '123e4567-e89b-42d3-a456-426614174010']
  ]);
  assert.equal(client.calls[0].payload.is_visible, true);
  assert.equal(client.calls[0].payload.sort_order, 7);
});

test('rejects empty category names before writing', async () => {
  const client = categoryClient();
  await assert.rejects(
    saveMenuCategory(client, '123e4567-e89b-42d3-a456-426614174010', { name: '   ' }),
    /اسم القسم/
  );
  assert.equal(client.calls.length, 0);
});


test('deletes only an empty category through the guarded tenant RPC', async () => {
  const client = categoryClient();
  const { deleteMenuCategory } = await import('../src/lib/restaurant-service.js');
  assert.equal(await deleteMenuCategory(client, '123e4567-e89b-42d3-a456-426614174010', '123e4567-e89b-42d3-a456-426614174011'), true);
  assert.deepEqual(client.calls[0], {
    rpc: 'delete_empty_menu_category',
    args: { p_restaurant_id: '123e4567-e89b-42d3-a456-426614174010', p_category_id: '123e4567-e89b-42d3-a456-426614174011' }
  });
});


function profileClient() {
  const calls = [];
  return {
    calls,
    auth: { getUser: async () => ({ data: { user: { id: 'owner-1' } }, error: null }) },
    from(table) {
      const query = { table, payload: null, filters: [] };
      const chain = {
        update(payload) { query.operation = 'update'; query.payload = payload; return chain; },
        eq(column, value) { query.filters.push([column, value]); return chain; },
        select() { return chain; },
        async single() { calls.push(query); return { data: { id: '123e4567-e89b-42d3-a456-426614174010', ...query.payload }, error: null }; }
      };
      return chain;
    }
  };
}

test('validates restaurant contact fields and HTTPS image URLs before database writes', async () => {
  const { updateRestaurant } = await import('../src/lib/restaurant-service.js');
  const invalidCases = [
    { whatsapp: '12345' },
    { phone: 'abc123456' },
    { description: 'x'.repeat(1001) },
    { address: 'x'.repeat(251) },
    { logo_url: 'javascript:alert(1)' },
    { cover_url: 'http://example.com/cover.png' },
    { logo_url: 'https://user:pass@example.com/logo.png' }
  ];
  for (const changes of invalidCases) {
    const client = profileClient();
    await assert.rejects(updateRestaurant(client, '123e4567-e89b-42d3-a456-426614174010', changes));
    assert.equal(client.calls.length, 0);
  }
});

test('normalizes valid restaurant profile fields and accepts HTTPS image URLs', async () => {
  const { updateRestaurant } = await import('../src/lib/restaurant-service.js');
  const client = profileClient();
  const result = await updateRestaurant(client, '123e4567-e89b-42d3-a456-426614174010', {
    name: ' مطعم النخيل ',
    description: '  أكلات عراقية  ',
    phone: '+964 33 123 4567',
    whatsapp: '+964 770 123 4567',
    address: ' بغداد ',
    logo_url: 'https://cdn.example.com/logo.webp'
  });
  assert.equal(result.name, 'مطعم النخيل');
  assert.equal(result.description, 'أكلات عراقية');
  assert.equal(result.phone, '+964 33 123 4567');
  assert.equal(result.whatsapp, '+964 770 123 4567');
  assert.equal(result.address, 'بغداد');
  assert.equal(result.logo_url, 'https://cdn.example.com/logo.webp');
  assert.deepEqual(client.calls[0].filters, [['id', '123e4567-e89b-42d3-a456-426614174010']]);
});

test('rejects unsafe external menu image URLs before saving a menu item', async () => {
  const { saveMenuItem } = await import('../src/lib/restaurant-service.js');
  let writes = 0;
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'owner-1' } }, error: null }) },
    from(table) {
      const chain = {
        select() { return chain; },
        eq() { return chain; },
        async single() { return { data: { currency: 'IQD' }, error: null }; },
        insert() { writes++; return chain; },
        update() { writes++; return chain; }
      };
      return chain;
    }
  };
  await assert.rejects(saveMenuItem(client, '123e4567-e89b-42d3-a456-426614174010', {
    category_id: '123e4567-e89b-42d3-a456-426614174011',
    name: 'وجبة اختبار',
    price_minor: 1000,
    image_url: 'data:text/html,<script>alert(1)</script>'
  }), /HTTPS/);
  assert.equal(writes, 0);
});

test('rejects non-text category names before database writes', async () => {
  const client = categoryClient();
  await assert.rejects(
    saveMenuCategory(client, '123e4567-e89b-42d3-a456-426614174010', { name: 123 }),
    /يجب إدخال نص صحيح/
  );
  assert.equal(client.calls.length, 0);
});


test('updates a restaurant template only when it belongs to the supported template library', async () => {
  const { updateRestaurant } = await import('../src/lib/restaurant-service.js');
  const client = profileClient();
  const result = await updateRestaurant(client, '123e4567-e89b-42d3-a456-426614174010', { template: 'modern' });
  assert.equal(result.template, 'modern');
  assert.deepEqual(client.calls[0].payload, { template: 'modern' });
});

test('rejects unknown restaurant templates before database writes', async () => {
  const { updateRestaurant } = await import('../src/lib/restaurant-service.js');
  for (const template of ['unknown', 'signature<script>', null, 123]) {
    const client = profileClient();
    await assert.rejects(updateRestaurant(client, '123e4567-e89b-42d3-a456-426614174010', { template }), /قالب الموقع المختار/);
    assert.equal(client.calls.length, 0);
  }
});

test('rejects non-text restaurant profile fields before database writes', async () => {
  const { updateRestaurant } = await import('../src/lib/restaurant-service.js');
  for (const changes of [
    { name: 123 },
    { description: { unexpected: true } },
    { phone: 964770123456 },
    { logo_url: { href: 'https://example.com/logo.webp' } }
  ]) {
    const client = profileClient();
    await assert.rejects(updateRestaurant(client, '123e4567-e89b-42d3-a456-426614174010', changes));
    assert.equal(client.calls.length, 0);
  }
});

test('rejects string menu prices and non-text currency before database writes', async () => {
  const { saveMenuItem } = await import('../src/lib/restaurant-service.js');
  let writes = 0;
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'owner-1' } }, error: null }) },
    from() {
      return {
        select() { return this; },
        eq() { return this; },
        async single() { return { data: { currency: 'IQD' }, error: null }; },
        insert() { writes++; return this; },
        update() { writes++; return this; }
      };
    }
  };
  await assert.rejects(saveMenuItem(client, '123e4567-e89b-42d3-a456-426614174010', {
    category_id: '123e4567-e89b-42d3-a456-426614174011', name: 'وجبة اختبار', price_minor: '1200', currency: 'IQD'
  }), /رقم وليس كنص/);
  await assert.rejects(saveMenuItem(client, '123e4567-e89b-42d3-a456-426614174010', {
    category_id: '123e4567-e89b-42d3-a456-426614174011', name: 'وجبة اختبار', price_minor: 1200, currency: { code: 'IQD' }
  }), /عملة الوجبة يجب أن تكون نصاً/);
  assert.equal(writes, 0);
});


test('rejects invalid restaurant currency, locale and brand types without writes', async () => {
  const { updateRestaurant } = await import('../src/lib/restaurant-service.js');
  for (const changes of [
    { currency: { code: 'IQD' } },
    { locale: 'fr' },
    { brand_primary: 123 },
    { brand_accent: [] }
  ]) {
    const client = profileClient();
    await assert.rejects(updateRestaurant(client, '123e4567-e89b-42d3-a456-426614174010', changes));
    assert.equal(client.calls.length, 0);
  }
});

test('rejects invalid category description, ordering and visibility types', async () => {
  for (const category of [
    { name: 'قسم', description: { text: 'bad' } },
    { name: 'قسم', sort_order: '2' },
    { name: 'قسم', sort_order: -1 },
    { name: 'قسم', is_visible: 'false' }
  ]) {
    const client = categoryClient();
    await assert.rejects(saveMenuCategory(client, '123e4567-e89b-42d3-a456-426614174010', category));
    assert.equal(client.calls.length, 0);
  }
});

test('rejects unsupported menu item status and invalid sort order before writes', async () => {
  const { saveMenuItem } = await import('../src/lib/restaurant-service.js');
  for (const invalid of [{ status: 'published' }, { sort_order: -1 }, { sort_order: '3' }]) {
    let writes = 0;
    const client = {
      auth: { getUser: async () => ({ data: { user: { id: 'owner-1' } }, error: null }) },
      from() {
        return {
          select() { return this; },
          eq() { return this; },
          async single() { return { data: { currency: 'IQD' }, error: null }; },
          insert() { writes++; return this; },
          update() { writes++; return this; }
        };
      }
    };
    await assert.rejects(saveMenuItem(client, '123e4567-e89b-42d3-a456-426614174010', {
      category_id: '123e4567-e89b-42d3-a456-426614174011', name: 'وجبة اختبار', price_minor: 1000, ...invalid
    }));
    assert.equal(writes, 0);
  }
});

test('rejects non-text domain hostnames and staff invitation emails before RPC calls', async () => {
  const { registerRestaurantDomain, createRestaurantStaffInvitation } = await import('../src/lib/restaurant-service.js');
  const client = categoryClient();
  await assert.rejects(registerRestaurantDomain(client, '123e4567-e89b-42d3-a456-426614174010', { hostname: 'example.com' }));
  await assert.rejects(createRestaurantStaffInvitation(client, '123e4567-e89b-42d3-a456-426614174010', 123, 'editor'));
  assert.equal(client.calls.length, 0);
});


test('rejects non-object and unexpected fields in restaurant, profile, category and item payloads', async () => {
  const { createRestaurant, updateRestaurant, saveMenuItem } = await import('../src/lib/restaurant-service.js');
  const authClient = {
    auth: { getUser: async () => ({ data: { user: { id: 'owner-1' } }, error: null }) },
    calls: [],
    from() {
      const chain = {
        insert(payload) { authClient.calls.push(payload); return chain; },
        update(payload) { authClient.calls.push(payload); return chain; },
        select() { return chain; },
        eq() { return chain; },
        async single() { return { data: {}, error: null }; }
      };
      return chain;
    }
  };
  await assert.rejects(createRestaurant(authClient, []));
  await assert.rejects(updateRestaurant(authClient, '123e4567-e89b-42d3-a456-426614174010', { owner_user_id: 'attacker' }));
  await assert.rejects(saveMenuCategory(authClient, '123e4567-e89b-42d3-a456-426614174010', { name: 'قسم', restaurant_id: 'other-tenant' }));
  await assert.rejects(saveMenuItem(authClient, '123e4567-e89b-42d3-a456-426614174010', {
    category_id: '123e4567-e89b-42d3-a456-426614174011', name: 'وجبة', price_minor: 1000, is_admin: true
  }));
  await assert.rejects(updateRestaurant(authClient, '123e4567-e89b-42d3-a456-426614174010', null));
  assert.equal(authClient.calls.length, 0);
});


test('preserves an existing menu item image when an edit omits image_url', async () => {
  const { saveMenuItem } = await import('../src/lib/restaurant-service.js');
  const calls = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'owner-1' } }, error: null }) },
    from(table) {
      const query = { table, payload: null, filters: [] };
      const chain = {
        select() { return chain; },
        eq(key, value) { query.filters.push([key, value]); return chain; },
        update(payload) { query.payload = payload; calls.push(query); return chain; },
        async single() {
          if (table === 'restaurants') return { data: { currency: 'IQD' }, error: null };
          return { data: { id: '123e4567-e89b-42d3-a456-426614174012', ...query.payload }, error: null };
        }
      };
      return chain;
    }
  };
  await saveMenuItem(client, '123e4567-e89b-42d3-a456-426614174010', {
    id: '123e4567-e89b-42d3-a456-426614174012', category_id: '123e4567-e89b-42d3-a456-426614174011', name: 'حمص', price_minor: 4000
  });
  const update = calls.find(call => call.table === 'menu_items');
  assert.ok(update);
  assert.equal(Object.hasOwn(update.payload, 'image_url'), false);
  assert.deepEqual(update.filters, [['id', '123e4567-e89b-42d3-a456-426614174012'], ['restaurant_id', '123e4567-e89b-42d3-a456-426614174010']]);
});

test('allows an explicit empty image_url to clear a menu item image', async () => {
  const { saveMenuItem } = await import('../src/lib/restaurant-service.js');
  const calls = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'owner-1' } }, error: null }) },
    from(table) {
      const query = { table, payload: null };
      const chain = {
        select() { return chain; },
        eq() { return chain; },
        update(payload) { query.payload = payload; calls.push(query); return chain; },
        async single() {
          if (table === 'restaurants') return { data: { currency: 'IQD' }, error: null };
          return { data: { id: '123e4567-e89b-42d3-a456-426614174012', ...query.payload }, error: null };
        }
      };
      return chain;
    }
  };
  await saveMenuItem(client, '123e4567-e89b-42d3-a456-426614174010', {
    id: '123e4567-e89b-42d3-a456-426614174012', category_id: '123e4567-e89b-42d3-a456-426614174011', name: 'حمص', price_minor: 4000, image_url: ''
  });
  const update = calls.find(call => call.table === 'menu_items');
  assert.equal(update.payload.image_url, null);
});

test('requires a boolean when publishing or unpublishing a restaurant', async () => {
  const { setRestaurantPublished } = await import('../src/lib/restaurant-service.js');
  for (const invalid of ['false', 0, 1, null, {}, []]) {
    const client = categoryClient();
    await assert.rejects(setRestaurantPublished(client, '123e4567-e89b-42d3-a456-426614174010', invalid));
    assert.equal(client.calls.length, 0);
  }
});


test('deletes a menu item only within the selected restaurant after checking its asset pointer', async () => {
  const { deleteMenuItem } = await import('../src/lib/restaurant-service.js');
  const calls = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'owner-1' } }, error: null }) },
    from(table) {
      const query = { table, filters: [] };
      const chain = {
        select(columns) { query.select = columns; return chain; },
        eq(column, value) { query.filters.push([column, value]); return chain; },
        async maybeSingle() {
          calls.push({ ...query, operation: 'read' });
          return { data: { image_path: null }, error: null };
        },
        delete() { query.operation = 'delete'; return chain; },
        async single() {
          calls.push({ ...query });
          return { data: { id: '123e4567-e89b-42d3-a456-426614174012' }, error: null };
        }
      };
      return chain;
    },
    storage: { from() { return { remove: async () => ({ error: null }) }; } }
  };
  const result = await deleteMenuItem(client, '123e4567-e89b-42d3-a456-426614174000',
    '123e4567-e89b-42d3-a456-426614174001');
  assert.equal(result.id, '123e4567-e89b-42d3-a456-426614174012');
  assert.deepEqual(calls[0].filters, [
    ['id', '123e4567-e89b-42d3-a456-426614174001'],
    ['restaurant_id', '123e4567-e89b-42d3-a456-426614174000']
  ]);
  assert.equal(calls[1].operation, 'delete');
  assert.deepEqual(calls[1].filters, [
    ['restaurant_id', '123e4567-e89b-42d3-a456-426614174000'],
    ['id', '123e4567-e89b-42d3-a456-426614174001']
  ]);
});

 
test('staff administration rejects malformed tenant and member identifiers before RPC calls', async () => {
  const {
    listRestaurantStaff, updateRestaurantStaffRole, removeRestaurantStaff,
    listRestaurantStaffInvitations, revokeRestaurantStaffInvitation
  } = await import('../src/lib/restaurant-service.js');
  const client = {
    from: () => ({}),
    auth: { getUser: async () => ({ data: { user: { id: 'owner-1' } }, error: null }) },
    rpc: async () => { throw new Error('RPC must not be called'); }
  };
  await assert.rejects(listRestaurantStaff(client, 'bad-id'), /معرّف المطعم/);
  await assert.rejects(updateRestaurantStaffRole(client, 'bad-id', 'bad-user', 'manager'), /معرّف المطعم/);
  await assert.rejects(removeRestaurantStaff(client, '123e4567-e89b-42d3-a456-426614174000', 'bad-user'), /معرّف الموظف/);
  await assert.rejects(listRestaurantStaffInvitations(client, 'bad-id'), /معرّف المطعم/);
  await assert.rejects(revokeRestaurantStaffInvitation(client, '123e4567-e89b-42d3-a456-426614174000', 'bad-invite'), /معرّف الدعوة/);
});

test('staff invitations require a valid 256-bit token and a complete server confirmation', async () => {
  const {
    createRestaurantStaffInvitation, acceptRestaurantStaffInvitation
  } = await import('../src/lib/restaurant-service.js');
  const restaurantId = '123e4567-e89b-42d3-a456-426614174000';
  const token = 'a'.repeat(64);
  let calls = [];
  const makeClient = response => ({
    from: () => ({}),
    auth: { getUser: async () => ({ data: { user: { id: 'owner-1' } }, error: null }) },
    rpc: async (name,args) => { calls.push({name,args}); return {data:response,error:null}; }
  });
  const badClient = makeClient([{ invitation_id: restaurantId, invited_email: 'staff@example.com', invited_role: 'editor', invite_token: 'short', expires_at: '2027-01-01T00:00:00Z' }]);
  await assert.rejects(createRestaurantStaffInvitation(badClient, restaurantId, 'staff@example.com', 'editor'), /تأكيد إنشاء دعوة/);
  assert.equal(calls.length, 1);
  calls = [];
  const invalidTokenClient = makeClient([]);
  await assert.rejects(acceptRestaurantStaffInvitation(invalidTokenClient, 'short'), /رابط دعوة/);
  assert.equal(calls.length, 0);
  const incompleteAcceptanceClient = makeClient([]);
  await assert.rejects(acceptRestaurantStaffInvitation(incompleteAcceptanceClient, token), /تأكيد قبول دعوة/);
  assert.equal(calls.length, 1);
});

test('staff invitation creation normalizes email and accepts only confirmed token responses', async () => {
  const { createRestaurantStaffInvitation } = await import('../src/lib/restaurant-service.js');
  const restaurantId = '123e4567-e89b-42d3-a456-426614174000';
  const response = {
    invitation_id: '123e4567-e89b-42d3-a456-426614174001',
    invited_email: 'staff@example.com',
    invited_role: 'manager',
    invite_token: 'b'.repeat(64),
    expires_at: '2027-01-01T00:00:00Z'
  };
  let args;
  const client = {
    from: () => ({}),
    auth: { getUser: async () => ({ data: { user: { id: 'owner-1' } }, error: null }) },
    rpc: async (name, payload) => { args = payload; return {data:[response],error:null}; }
  };
  assert.deepEqual(await createRestaurantStaffInvitation(client, restaurantId, ' STAFF@EXAMPLE.COM ', 'manager'), response);
  assert.equal(args.p_email, 'staff@example.com');
});


test('restaurant data operations reject malformed tenant IDs before authentication or database access', async () => {
  const service = await import('../src/lib/restaurant-service.js');
  let authCalls = 0;
  let dataCalls = 0;
  const client = {
    from() { dataCalls++; throw new Error('database must not be called'); },
    rpc() { dataCalls++; throw new Error('RPC must not be called'); },
    functions: { invoke() { dataCalls++; throw new Error('function must not be called'); } },
    auth: { getUser: async () => { authCalls++; return { data: { user: { id: 'owner-1' } }, error: null }; } }
  };
  const invalid = 'not-a-uuid';
  const checks = [
    () => service.getMyRestaurantRole(client, invalid),
    () => service.updateRestaurant(client, invalid, { name: 'مطعم' }),
    () => service.setRestaurantPublished(client, invalid, false),
    () => service.getRestaurantDomain(client, invalid),
    () => service.registerRestaurantDomain(client, invalid, 'menu.example.com'),
    () => service.verifyRestaurantDomain(client, invalid),
    () => service.listMenu(client, invalid),
    () => service.saveMenuCategory(client, invalid, { name: 'المقبلات' }),
    () => service.saveMenuItem(client, invalid, { category_id: '123e4567-e89b-42d3-a456-426614174011', name: 'حمص', price_minor: 1000 }),
    () => service.deleteMenuCategory(client, invalid, '123e4567-e89b-42d3-a456-426614174011'),
    () => service.deleteMenuItem(client, invalid, '123e4567-e89b-42d3-a456-426614174012'),
    () => service.listRestaurantOrders(client, invalid),
    () => service.updateRestaurantOrderStatus(client, invalid, '123e4567-e89b-42d3-a456-426614174013', 'confirmed', 'new')
  ];
  for (const check of checks) await assert.rejects(check, /معرّف المطعم/);
  assert.equal(authCalls, 0);
  assert.equal(dataCalls, 0);
});

test('menu and order mutations reject malformed record IDs before database access', async () => {
  const service = await import('../src/lib/restaurant-service.js');
  let calls = 0;
  const client = {
    from() { calls++; throw new Error('database must not be called'); },
    rpc() { calls++; throw new Error('RPC must not be called'); },
    auth: { getUser: async () => ({ data: { user: { id: 'owner-1' } }, error: null }) }
  };
  const restaurantId = '123e4567-e89b-42d3-a456-426614174010';
  await assert.rejects(service.saveMenuCategory(client, restaurantId, { id: 'bad-category', name: 'المقبلات' }), /معرّف القسم/);
  await assert.rejects(service.saveMenuItem(client, restaurantId, { id: 'bad-item', category_id: '123e4567-e89b-42d3-a456-426614174011', name: 'حمص', price_minor: 1000 }), /معرّف الوجبة/);
  await assert.rejects(service.saveMenuItem(client, restaurantId, { category_id: 'bad-category', name: 'حمص', price_minor: 1000 }), /معرّف القسم/);
  await assert.rejects(service.deleteMenuCategory(client, restaurantId, 'bad-category'), /معرّف القسم/);
  await assert.rejects(service.deleteMenuItem(client, restaurantId, 'bad-item'), /معرّف الوجبة/);
  await assert.rejects(service.updateRestaurantOrderStatus(client, restaurantId, 'bad-order', 'confirmed', 'new'), /معرّف الطلب/);
  assert.equal(calls, 0);
});
