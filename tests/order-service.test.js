import test from 'node:test';
import assert from 'node:assert/strict';
import { submitGuestOrder } from '../src/lib/order-service.js';

const uuid = '123e4567-e89b-42d3-a456-426614174000';

function mockClient() {
  const calls = [];
  return {
    calls,
    functions: {
      invoke: async (name, options) => {
        calls.push({ name, options });
        return { data: { order: { order_id: uuid, total_minor: 500 } }, error: null };
      }
    }
  };
}

test('submits only item identifiers and quantities, never client prices', async () => {
  const client = mockClient();
  await submitGuestOrder(client, {
    restaurantSlug: 'my-restaurant',
    customerName: 'Customer',
    customerPhone: '07700000000',
    deliveryAddress: 'Baghdad',
    notes: 'No onions',
    idempotencyKey: uuid,
    items: [{ menu_item_id: uuid, quantity: 2, price_minor: 1, price: 0 }]
  });
  assert.equal(client.calls.length, 1);
  assert.equal(client.calls[0].name, 'submit-order');
  assert.deepEqual(client.calls[0].options.body.items, [{ menu_item_id: uuid, quantity: 2 }]);
  assert.equal('price_minor' in client.calls[0].options.body.items[0], false);
});

test('rejects duplicate item identifiers before contacting the server', async () => {
  const client = mockClient();
  await assert.rejects(
    submitGuestOrder(client, {
      restaurantSlug: 'my-restaurant',
      customerName: 'Customer',
      customerPhone: '07700000000',
      idempotencyKey: uuid,
      items: [{ menu_item_id: uuid, quantity: 1 }, { menu_item_id: uuid, quantity: 2 }]
    }),
    /اجمع الكمية/
  );
  assert.equal(client.calls.length, 0);
});

test('rejects invalid quantities and idempotency keys', async () => {
  const client = mockClient();
  await assert.rejects(
    submitGuestOrder(client, {
      restaurantSlug: 'my-restaurant',
      customerName: 'Customer',
      customerPhone: '07700000000',
      idempotencyKey: 'not-a-uuid',
      items: [{ menu_item_id: uuid, quantity: 1 }]
    }),
    /معرّف الطلب/
  );
  await assert.rejects(
    submitGuestOrder(client, {
      restaurantSlug: 'my-restaurant',
      customerName: 'Customer',
      customerPhone: '07700000000',
      idempotencyKey: uuid,
      items: [{ menu_item_id: uuid, quantity: 51 }]
    }),
    /الكميات/
  );
  assert.equal(client.calls.length, 0);
});

test('rejects null and non-object cart entries without throwing a TypeError', async () => {
  const client = mockClient();
  for (const invalidItem of [null, undefined, 'not-an-item', 42, []]) {
    await assert.rejects(
      submitGuestOrder(client, {
        restaurantSlug: 'my-restaurant',
        customerName: 'Customer',
        customerPhone: '07700000000',
        idempotencyKey: uuid,
        items: [invalidItem]
      }),
      /الوجبات والكميات/
    );
  }
  assert.equal(client.calls.length, 0);
});

test('rejects malformed UUID-shaped menu item identifiers before contacting the server', async () => {
  const client = mockClient();
  await assert.rejects(
    submitGuestOrder(client, {
      restaurantSlug: 'my-restaurant',
      customerName: 'Customer',
      customerPhone: '07700000000',
      idempotencyKey: uuid,
      items: [{ menu_item_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', quantity: 1 }]
    }),
    /الوجبات والكميات/
  );
  assert.equal(client.calls.length, 0);
});

test('requires a confirmed order identifier in the server response', async () => {
  const client = { functions: { invoke: async () => ({ data: { order: {} }, error: null }) } };
  await assert.rejects(
    submitGuestOrder(client, {
      restaurantSlug: 'my-restaurant',
      customerName: 'Customer',
      customerPhone: '07700000000',
      idempotencyKey: uuid,
      items: [{ menu_item_id: uuid, quantity: 1 }]
    }),
    /تأكيد طلب صالح/
  );
});


test('rejects customer phone values with letters or too few/many digits', async () => {
  const client = mockClient();
  for (const phone of ['abcde', '1234', '+964 770 123 4567 8901 2345']) {
    await assert.rejects(
      submitGuestOrder(client, {
        restaurantSlug: 'my-restaurant',
        customerName: 'Customer',
        customerPhone: phone,
        idempotencyKey: uuid,
        items: [{ menu_item_id: uuid, quantity: 1 }]
      }),
      /رقم هاتف صحيح/
    );
  }
  assert.equal(client.calls.length, 0);
});

test('accepts formatted international customer phone numbers', async () => {
  const client = mockClient();
  await submitGuestOrder(client, {
    restaurantSlug: 'my-restaurant',
    customerName: 'Customer',
    customerPhone: '+964 (770) 123-4567',
    idempotencyKey: uuid,
    items: [{ menu_item_id: uuid, quantity: 1 }]
  });
  assert.equal(client.calls.length, 1);
});

test('rejects non-string guest order fields without coercing them', async () => {
  const invalidCases = [
    { customerName: 123 },
    { customerPhone: 770000000 },
    { deliveryAddress: { street: 'Main' } },
    { notes: ['urgent'] },
    { restaurantSlug: 123 },
    { idempotencyKey: 42 }
  ];
  for (const invalid of invalidCases) {
    const client = mockClient();
    await assert.rejects(
      submitGuestOrder(client, {
        restaurantSlug: 'my-restaurant',
        customerName: 'Customer',
        customerPhone: '07700000000',
        idempotencyKey: uuid,
        items: [{ menu_item_id: uuid, quantity: 1 }],
        ...invalid
      }),
      /بيانات الطلب يجب أن تكون نصوصاً صحيحة/
    );
    assert.equal(client.calls.length, 0);
  }
});

test('rejects string quantities and non-string menu item identifiers', async () => {
  const client = mockClient();
  for (const item of [
    { menu_item_id: uuid, quantity: '2' },
    { menu_item_id: 123, quantity: 2 }
  ]) {
    await assert.rejects(
      submitGuestOrder(client, {
        restaurantSlug: 'my-restaurant',
        customerName: 'Customer',
        customerPhone: '07700000000',
        idempotencyKey: uuid,
        items: [item]
      }),
      /الوجبات والكميات/
    );
  }
  assert.equal(client.calls.length, 0);
});


test('forwards the snake_case delivery address alias when camelCase is omitted', async () => {
  const client = mockClient();
  await submitGuestOrder(client, {
    restaurantSlug: 'my-restaurant',
    customerName: 'Customer',
    customerPhone: '07700000000',
    delivery_address: 'Basra, Main Street',
    idempotencyKey: uuid,
    items: [{ menu_item_id: uuid, quantity: 1 }]
  });
  assert.equal(client.calls[0].options.body.delivery_address, 'Basra, Main Street');
});


test('rejects a malformed server order identifier instead of treating the order as confirmed', async () => {
  for (const orderId of ['not-a-uuid', '<script>alert(1)</script>', '', 123]) {
    const client = { functions: { invoke: async () => ({ data: { order: { order_id: orderId } }, error: null }) } };
    await assert.rejects(
      submitGuestOrder(client, {
        restaurantSlug: 'my-restaurant',
        customerName: 'Customer',
        customerPhone: '07700000000',
        idempotencyKey: uuid,
        items: [{ menu_item_id: uuid, quantity: 1 }]
      }),
      /تأكيد طلب صالح/
    );
  }
});

test('accepts a UUID-confirmed server order identifier', async () => {
  const client = mockClient();
  const result = await submitGuestOrder(client, {
    restaurantSlug: 'my-restaurant',
    customerName: 'Customer',
    customerPhone: '07700000000',
    idempotencyKey: uuid,
    items: [{ menu_item_id: uuid, quantity: 1 }]
  });
  assert.equal(result.order_id, uuid);
});


test('forwards authenticated owner preview mode only when explicitly enabled', async () => {
  const client = mockClient();
  await submitGuestOrder(client, {
    restaurantSlug: 'my-restaurant',
    customerName: 'Customer',
    customerPhone: '07700000000',
    idempotencyKey: uuid,
    items: [{ menu_item_id: uuid, quantity: 1 }],
    preview: true
  });
  assert.equal(client.calls[0].options.body.preview, true);

  const publicClient = mockClient();
  await submitGuestOrder(publicClient, {
    restaurantSlug: 'my-restaurant',
    customerName: 'Customer',
    customerPhone: '07700000000',
    idempotencyKey: uuid,
    items: [{ menu_item_id: uuid, quantity: 1 }]
  });
  assert.equal('preview' in publicClient.calls[0].options.body, false);
});
