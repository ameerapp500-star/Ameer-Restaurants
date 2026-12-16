import test from 'node:test';
import assert from 'node:assert/strict';
import { saveSubscriptionPlan, loadSubscriptionAdmin, recordSubscriptionPayment, assignRestaurantTrial, scheduleSubscriptionCancellation } from '../src/lib/subscription-service.js';

function mockClient() {
  const calls = [];
  return {
    calls,
    functions: {
      invoke: async (name, options) => {
        calls.push({ name, options });
        return { data: { plan: { id: 'plan-1' } }, error: null };
      }
    }
  };
}

const validPlan = {
  id: '123e4567-e89b-42d3-a456-426614174000',
  name: 'Basic',
  code: 'basic',
  description: '',
  billing_interval: 'month',
  currency: 'IQD',
  price_minor: 1000,
  max_menu_items: 20,
  max_staff: 2,
  custom_domain_enabled: false,
  features: [],
  is_active: true,
  sort_order: 1
};

test('sends the fixed save_plan action and only documented plan fields', async () => {
  const client = mockClient();
  await saveSubscriptionPlan(client, validPlan);
  assert.equal(client.calls.length, 1);
  assert.equal(client.calls[0].name, 'platform-subscriptions');
  assert.equal(client.calls[0].options.body.action, 'save_plan');
  assert.deepEqual(Object.keys(client.calls[0].options.body).sort(),
    ['action', ...Object.keys(validPlan)].sort());
});

test('rejects caller-supplied action overrides and undocumented fields before invocation', async () => {
  for (const invalid of [
    { ...validPlan, action: 'assign_trial' },
    { ...validPlan, restaurant_id: '123e4567-e89b-42d3-a456-426614174000' },
    null,
    []
  ]) {
    const client = mockClient();
    await assert.rejects(saveSubscriptionPlan(client, invalid));
    assert.equal(client.calls.length, 0);
  }
});

test('preserves a valid update response', async () => {
  const client = mockClient();
  const result = await saveSubscriptionPlan(client, validPlan);
  assert.deepEqual(result, { id: 'plan-1' });
});


test('loads recorded payments alongside plans, subscriptions and events', async () => {
  const payments = [{ payment_id: 'payment-1', amount_minor: 20000, currency: 'IQD' }];
  const client = {
    functions: {
      invoke: async (name, options) => {
        assert.equal(name, 'platform-subscriptions');
        assert.equal(options.method, 'GET');
        return { data: { plans: [], subscriptions: [], events: [], payments }, error: null };
      }
    }
  };
  const result = await loadSubscriptionAdmin(client);
  assert.deepEqual(result.payments, payments);
});

test('sends a validated record_payment action to the platform subscription service', async () => {
  const calls = [];
  const payment = { payment_id: '123e4567-e89b-42d3-a456-426614174001', subscription_id: '123e4567-e89b-42d3-a456-426614174000', status: 'active' };
  const client = {
    functions: {
      invoke: async (name, options) => {
        calls.push({ name, options });
        return { data: { payment }, error: null };
      }
    }
  };
  const result = await recordSubscriptionPayment(client, {
    subscription_id: '123e4567-e89b-42d3-a456-426614174000',
    idempotency_key: '123e4567-e89b-42d3-a456-426614174003',
    amount_minor: 20000,
    currency: 'IQD',
    payment_method: 'cash',
    reference: 'receipt-1',
    notes: 'received'
  });
  assert.deepEqual(result, payment);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, 'platform-subscriptions');
  assert.equal(calls[0].options.body.action, 'record_payment');
  assert.equal(calls[0].options.body.idempotency_key, '123e4567-e89b-42d3-a456-426614174003');
  assert.equal(calls[0].options.body.amount_minor, 20000);
});

test('rejects malformed payment payloads before calling the platform service', async () => {
  const calls = [];
  const client = { functions: { invoke: async (...args) => { calls.push(args); return { data: {}, error: null }; } } };
  await assert.rejects(recordSubscriptionPayment(client, {
    subscription_id: 'not-a-uuid',
    amount_minor: -1,
    currency: 'IQD',
    payment_method: 'cash'
  }), /بيانات الدفعة غير صالحة/);
  assert.equal(calls.length, 0);
});


test('validates trial identifiers and duration before invoking the platform service', async () => {
  const client = mockClient();
  for (const [restaurantId, planId, days] of [
    ['bad-id', '123e4567-e89b-42d3-a456-426614174000', 7],
    ['123e4567-e89b-42d3-a456-426614174000', 'bad-id', 7],
    ['123e4567-e89b-42d3-a456-426614174000', '123e4567-e89b-42d3-a456-426614174000', 0],
    ['123e4567-e89b-42d3-a456-426614174000', '123e4567-e89b-42d3-a456-426614174000', 91],
    ['123e4567-e89b-42d3-a456-426614174000', '123e4567-e89b-42d3-a456-426614174000', 7.5]
  ]) {
    await assert.rejects(assignRestaurantTrial(client, restaurantId, planId, days), /بيانات التجربة المجانية/);
  }
  assert.equal(client.calls.length, 0);
});

test('requires a confirmed subscription id after assigning a trial', async () => {
  const client = mockClient();
  await assert.rejects(
    assignRestaurantTrial(client, '123e4567-e89b-42d3-a456-426614174000', '123e4567-e89b-42d3-a456-426614174000', 7),
    /لم يتم تأكيد إسناد التجربة/
  );
  assert.equal(client.calls.length, 1);
});

test('validates cancellation identifiers and requires explicit server confirmation', async () => {
  const client = mockClient();
  await assert.rejects(scheduleSubscriptionCancellation(client, 'bad-id'), /معرّف الاشتراك/);
  assert.equal(client.calls.length, 0);
  await assert.rejects(
    scheduleSubscriptionCancellation(client, '123e4567-e89b-42d3-a456-426614174000'),
    /لم يتم تأكيد جدولة إلغاء الاشتراك/
  );
  assert.equal(client.calls.length, 1);
});

test('accepts server-confirmed trial assignment and scheduled cancellation', async () => {
  const id = '123e4567-e89b-42d3-a456-426614174000';
  const calls = [];
  const client = { functions: { invoke: async (name, options) => {
    calls.push({ name, options });
    return options.body.action === 'assign_trial'
      ? { data: { subscription_id: id, status: 'trialing' }, error: null }
      : { data: { cancel_at_period_end: true, effective_at: '2027-01-01T00:00:00Z' }, error: null };
  } } };
  const trial = await assignRestaurantTrial(client, id, id, 7);
  const cancellation = await scheduleSubscriptionCancellation(client, id);
  assert.equal(trial.subscription_id, id);
  assert.equal(cancellation.cancel_at_period_end, true);
  assert.equal(calls.length, 2);
});


test('requires a valid payment id, matching subscription and active renewal confirmation', async () => {
  const id = '123e4567-e89b-42d3-a456-426614174000';
  const invalidResponses = [
    { payment: { payment_id: 'bad-id', subscription_id: id, status: 'active' } },
    { payment: { payment_id: id, subscription_id: '123e4567-e89b-42d3-a456-426614174001', status: 'active' } },
    { payment: { payment_id: id, subscription_id: id, status: 'past_due' } },
    {},
    { payment: null }
  ];
  for (const response of invalidResponses) {
    const client = { functions: { invoke: async () => ({ data: response, error: null }) } };
    await assert.rejects(
      recordSubscriptionPayment(client, {
        subscription_id: id, idempotency_key: '123e4567-e89b-42d3-a456-426614174003', amount_minor: 20000, currency: 'IQD', payment_method: 'cash'
      }),
      /لم يتم تأكيد تسجيل الدفعة/
    );
  }
});

test('accepts a fully confirmed subscription payment renewal', async () => {
  const id = '123e4567-e89b-42d3-a456-426614174000';
  const payment = {
    payment_id: '123e4567-e89b-42d3-a456-426614174001',
    subscription_id: id,
    restaurant_id: '123e4567-e89b-42d3-a456-426614174002',
    status: 'active',
    current_period_start: '2026-12-16T00:00:00Z',
    current_period_end: '2027-01-16T00:00:00Z'
  };
  const client = { functions: { invoke: async () => ({ data: { payment }, error: null }) } };
  assert.deepEqual(await recordSubscriptionPayment(client, {
    subscription_id: id, idempotency_key: '123e4567-e89b-42d3-a456-426614174003', amount_minor: 20000, currency: 'IQD', payment_method: 'cash'
  }), payment);
});

test('requires a UUID idempotency key before sending a subscription payment', async () => {
  const calls = [];
  const client = { functions: { invoke: async (...args) => { calls.push(args); return { data: {}, error: null }; } } };
  const payment = {
    subscription_id: '123e4567-e89b-42d3-a456-426614174000',
    amount_minor: 20000,
    currency: 'IQD',
    payment_method: 'cash'
  };
  await assert.rejects(recordSubscriptionPayment(client, payment), /بيانات الدفعة غير صالحة/);
  await assert.rejects(recordSubscriptionPayment(client, { ...payment, idempotency_key: 'not-a-uuid' }), /بيانات الدفعة غير صالحة/);
  assert.equal(calls.length, 0);
});
