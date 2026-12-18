import test from 'node:test';
import assert from 'node:assert/strict';
import { clearPaymentIdempotencyKey, getPaymentIdempotencyKey, paymentPayloadFingerprint } from '../src/lib/payment-idempotency.js';

const uuidA = '123e4567-e89b-42d3-a456-426614174000';
const uuidB = '223e4567-e89b-42d3-a456-426614174000';
const payment = { subscription_id: uuidA, amount_minor: 20000, currency: 'IQD', payment_method: 'cash', reference: ' RCPT-1 ', notes: ' Received ' };

function memoryStorage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
}

test('reuses the same idempotency key for an exact retry after reload', () => {
  const storage = memoryStorage();
  const first = getPaymentIdempotencyKey({ storage, subscriptionId: uuidA, payment, createKey: () => uuidB });
  const second = getPaymentIdempotencyKey({ storage, subscriptionId: uuidA, payment, createKey: () => 'not-used' });
  assert.equal(second.key, first.key);
  assert.equal(second.fingerprint, first.fingerprint);
});

test('creates a new key when payment details change', () => {
  const storage = memoryStorage();
  const first = getPaymentIdempotencyKey({ storage, subscriptionId: uuidA, payment, createKey: () => uuidB });
  const changed = [
    { ...payment, amount_minor: 35000 },
    { ...payment, payment_method: 'bank_transfer' },
    { ...payment, reference: 'RCPT-2' },
    { ...payment, notes: 'Different receipt' },
    { ...payment, currency: 'USD' }
  ];
  for (const [index, nextPayment] of changed.entries()) {
    const nextKey = '323e4567-e89b-42d3-a456-42661417400' + index;
    const result = getPaymentIdempotencyKey({ storage, subscriptionId: uuidA, payment: nextPayment, currentFingerprint: first.fingerprint, currentKey: first.key, createKey: () => nextKey });
    assert.notEqual(result.key, first.key);
    assert.equal(result.fingerprint, paymentPayloadFingerprint(nextPayment));
  }
});

test('does not reuse a key from another subscription', () => {
  const storage = memoryStorage();
  const first = getPaymentIdempotencyKey({ storage, subscriptionId: uuidA, payment, createKey: () => uuidB });
  const otherSubscription = '323e4567-e89b-42d3-a456-426614174000';
  const second = getPaymentIdempotencyKey({ storage, subscriptionId: otherSubscription, payment: { ...payment, subscription_id: otherSubscription }, createKey: () => '423e4567-e89b-42d3-a456-426614174000' });
  assert.notEqual(second.key, first.key);
});

test('clears only the matching completed payment attempt', () => {
  const storage = memoryStorage();
  const first = getPaymentIdempotencyKey({ storage, subscriptionId: uuidA, payment, createKey: () => uuidB });
  clearPaymentIdempotencyKey(storage, uuidA, 'different-fingerprint');
  assert.ok(storage.getItem('ameer:subscription-payment:' + uuidA));
  clearPaymentIdempotencyKey(storage, uuidA, first.fingerprint);
  assert.equal(storage.getItem('ameer:subscription-payment:' + uuidA), null);
});

test('keeps the exact key in memory when browser storage is unavailable', () => {
  const first = getPaymentIdempotencyKey({ storage: null, subscriptionId: uuidA, payment, createKey: () => uuidB });
  const retry = getPaymentIdempotencyKey({ storage: null, subscriptionId: uuidA, payment, currentFingerprint: first.fingerprint, currentKey: first.key, createKey: () => '523e4567-e89b-42d3-a456-426614174000' });
  assert.equal(retry.key, first.key);
});