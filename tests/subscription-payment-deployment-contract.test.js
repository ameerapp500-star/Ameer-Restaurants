import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const [edge, service, adminUi, migration] = await Promise.all([
  read('../supabase/functions/platform-subscriptions/index.ts'),
  read('../src/lib/subscription-service.js'),
  read('../src/lib/platform-admin-ui.js'),
  read('../supabase/migrations/20261216150000_idempotent_subscription_payment_recording.sql')
]);

test('subscription Edge Function accepts only the idempotent payment contract', () => {
  assert.match(edge, /"action",\s*"subscription_id",\s*"idempotency_key",\s*"amount_minor"/);
  assert.match(edge, /typeof body\.idempotency_key !== "string"/);
  assert.match(edge, /!uuid\.test\(body\.idempotency_key\)/);
  assert.match(edge, /p_idempotency_key:\s*body\.idempotency_key/);
});

test('subscription client validates and forwards the exact idempotency key', () => {
  const start = service.indexOf('export async function recordSubscriptionPayment');
  const end = service.indexOf('\n}', start) + 2;
  const handler = service.slice(start, end);
  assert.notEqual(start, -1);
  assert.match(handler, /typeof payment\.idempotency_key !== 'string'/);
  assert.match(handler, /!uuid\.test\(payment\.idempotency_key\)/);
  assert.match(handler, /action:\s*'record_payment',\s*\.\.\.payment/);
});

test('admin UI retains a payment key across a failed retry and clears it only after success', () => {
  const start = adminUi.indexOf("root.querySelectorAll('[data-payment-form]')");
  const end = adminUi.indexOf("root.querySelectorAll('[data-cancel-subscription]')", start);
  const handler = adminUi.slice(start, end);
  const invoke = handler.indexOf('await recordSubscriptionPayment');
  const clear = handler.indexOf('clearPaymentIdempotencyKey');
  const catchBlock = handler.indexOf('} catch(error)');
  assert.notEqual(start, -1);
  assert.ok(invoke >= 0 && clear > invoke && catchBlock > clear);
  assert.match(handler, /currentKey:\s*form\.dataset\.paymentIdempotencyKey/);
  assert.match(handler, /form\.dataset\.paymentIdempotencyKey\s*=\s*idempotency\.key/);
});

test('database migration enforces a unique non-null key and disables the legacy RPC', () => {
  assert.match(migration, /create unique index if not exists subscription_payments_idempotency_key_uidx/);
  assert.match(migration, /where idempotency_key is not null/);
  assert.match(migration, /revoke all on function public\.platform_record_subscription_payment\(uuid,bigint,text,text,text,text,uuid\)[\s\S]*?from public, anon, authenticated, service_role/);
  assert.match(migration, /grant execute on function public\.platform_record_subscription_payment\(uuid,uuid,bigint,text,text,text,text,uuid\)[\s\S]*?to service_role/);
});

test('same-key replay returns the original payment and rejects changed payloads', () => {
  assert.match(migration, /pg_advisory_xact_lock\(hashtextextended\('subscription-payment:' \|\| p_idempotency_key::text, 0\)\)/);
  assert.match(migration, /where p\.idempotency_key = p_idempotency_key/);
  assert.match(migration, /if found then[\s\S]*?return query select v_existing_payment_id/);
  assert.match(migration, /Payment idempotency key was already used for a different payment/);
  assert.match(migration, /v_existing_amount <> p_amount_minor/);
  assert.match(migration, /v_existing_payment_method <> p_payment_method/);
});

test('subscription admin API permits only configured origin and trusted Cloudflare Pages previews', () => {
  assert.match(edge, /const configuredOrigin = Deno\.env\.get\("PLATFORM_ADMIN_ALLOWED_ORIGIN"\)/);
  assert.match(edge, /allowedOrigins\.has\(requestOrigin\) \|\| previewOrigin/);
  assert.match(edge, /previewOrigin = \/\^https:/);
  assert.match(edge, /\[a-z0-9-\]\+/);
  assert.match(edge, /\\\.ameer-restaurants\\\.pages\\\.dev/);
  assert.match(edge, /Access-Control-Allow-Origin": requestOrigin/);
  assert.match(edge, /if \(!allowedOrigins\.has\(requestOrigin\) && !previewOrigin\)/);
});
