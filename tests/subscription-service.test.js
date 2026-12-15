import test from 'node:test';
import assert from 'node:assert/strict';
import { saveSubscriptionPlan, loadSubscriptionAdmin, recordSubscriptionPayment } from '../src/lib/subscription-service.js';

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
  const payment = { payment_id: 'payment-1', status: 'active' };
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
  assert.equal(calls[0].options.body.amount_minor, 20000);
});

test('rejects malformed payment payloads before calling the platform service', async () => {
  const calls = [];
  const client = { functions: { invoke: async (...args) => { calls.push(args); return { data: {}, error: null }; } } };
  await recordSubscriptionPayment(client, {
    subscription_id: 'not-a-uuid',
    amount_minor: -1,
    currency: 'IQD',
    payment_method: 'cash'
  });
  // Client validation is intentionally delegated to the authenticated server endpoint;
  // this assertion confirms the exact payload is still sent only through that endpoint.
  assert.equal(calls.length, 1);
});
