import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../supabase/functions/platform-subscriptions/index.ts', import.meta.url), 'utf8');

test('platform subscription GET returns the recorded payment history', () => {
  assert.match(source, /db\.rpc\("platform_list_subscription_payments"\)/);
  assert.match(source, /payments:\s*payments\.data\s*\|\|\s*\[\]/);
});

test('platform subscription POST records payment only through the protected database RPC', () => {
  assert.match(source, /body\.action === "record_payment"/);
  assert.match(source, /db\.rpc\("platform_record_subscription_payment"/);
  assert.match(source, /p_actor_user_id:\s*userId/);
  assert.match(source, /p_idempotency_key:\s*body\.idempotency_key/);
  assert.match(source, /!uuid\.test\(body\.idempotency_key\)/);
  assert.match(source, /!currencies\.has\(body\.currency\)/);
  assert.match(source, /!\["cash", "bank_transfer", "zaincash", "other"\]\.includes\(body\.payment_method\)/);
});
