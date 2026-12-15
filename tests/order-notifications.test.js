import test from 'node:test';
import assert from 'node:assert/strict';
import { diffOrderUpdates } from '../src/lib/order-notifications.js';

test('detects newly arrived orders without treating known orders as new', () => {
  const previous = new Map([['order-1', 'new']]);
  const result = diffOrderUpdates(previous, [
    { id: 'order-1', status: 'new' },
    { id: 'order-2', status: 'new' }
  ]);
  assert.deepEqual(result.updates.map(change => [change.type, change.order.id]), [['new', 'order-2']]);
  assert.equal(result.snapshot.size, 2);
});

test('detects status changes and records the previous state', () => {
  const previous = new Map([['order-1', 'preparing']]);
  const result = diffOrderUpdates(previous, [{ id: 'order-1', status: 'ready' }]);
  assert.deepEqual(result.updates.map(change => ({
    type: change.type,
    id: change.order.id,
    previousStatus: change.previousStatus
  })), [{ type: 'status', id: 'order-1', previousStatus: 'preparing' }]);
});

test('does not notify repeatedly for unchanged orders', () => {
  const previous = new Map([['order-1', 'ready']]);
  const result = diffOrderUpdates(previous, [{ id: 'order-1', status: 'ready' }]);
  assert.deepEqual(result.updates, []);
  assert.equal(result.snapshot.get('order-1'), 'ready');
});

test('ignores malformed rows and handles an empty result', () => {
  const result = diffOrderUpdates(new Map(), [null, {}, { id: 'order-2', status: 'new' }]);
  assert.deepEqual(result.updates.map(change => change.order.id), ['order-2']);
  assert.equal(diffOrderUpdates(new Map(), []).updates.length, 0);
});
