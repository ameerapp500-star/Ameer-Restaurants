import test from 'node:test';
import assert from 'node:assert/strict';
import { saveSubscriptionPlan } from '../src/lib/subscription-service.js';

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
