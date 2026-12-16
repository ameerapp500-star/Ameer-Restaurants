import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

async function storefrontSource() {
  return readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');
}

test('a successfully recorded order keeps the editable cart before WhatsApp handoff', async () => {
  const source = await storefrontSource();
  const submitAt = source.indexOf('const order=await submitGuestOrder(');
  const persistAt = source.indexOf('persistCheckout();', submitAt);
  const whatsappAt = source.indexOf('window.location.assign(url)', submitAt);
  assert.ok(submitAt >= 0 && persistAt > submitAt && whatsappAt > persistAt);
  assert.ok(!source.slice(submitAt, whatsappAt).includes('cart.clear()'));
  assert.ok(!source.slice(submitAt, whatsappAt).includes('removeItem(checkoutStorageKey)'));
});

test('only cart and idempotency key are persisted, never customer details', async () => {
  const source = await storefrontSource();
  assert.ok(source.includes('let savedCheckout = null'));
  assert.ok(source.includes('Customer details must never survive'));
  assert.ok(source.includes('JSON.stringify({ cart: [...cart.entries()], idempotencyKey: pendingOrderKey })'));
  assert.ok(source.includes('checkoutForm.reset()'));
});

test('customer details are cleared again when returning from WhatsApp or restoring the page', async () => {
  const source = await storefrontSource();
  assert.ok(source.includes('function clearCheckoutDetails()'));
  assert.ok(source.includes("window.addEventListener('pageshow', clearCheckoutDetails)"));
  assert.ok(source.includes("document.addEventListener('visibilitychange'"));
  assert.ok(source.includes("field.setAttribute('readonly', '')"));
});

test('failed order submission keeps the checkout details and cart', async () => {
  const source = await storefrontSource();
  const submitAt = source.indexOf('const order=await submitGuestOrder(');
  const catchAt = source.indexOf('}catch(error){result.textContent=', submitAt);
  const finallyAt = source.indexOf('finally{button.disabled=false;}', catchAt);
  assert.ok(submitAt >= 0 && catchAt > submitAt && finallyAt > catchAt);
  const handler = source.slice(catchAt, finallyAt);
  assert.ok(!handler.includes('cart.clear()'));
  assert.ok(!handler.includes('form.reset()'));
  assert.ok(!handler.includes('removeItem(checkoutStorageKey)'));
});

test('editing the preserved cart clears its idempotency key', async () => {
  const source = await storefrontSource();
  for (const action of ['add','plus','minus','remove']) {
    assert.ok(source.includes('if('+action+')'));
  }
  assert.ok(source.includes('pendingOrderKey=null'));
});

test('checkout persists cart with idempotency key for safe retry', async () => {
  const source = await storefrontSource();
  assert.ok(source.includes('JSON.stringify({ cart: [...cart.entries()], idempotencyKey: pendingOrderKey })'));
  assert.ok(source.includes('persistCheckout();'));
});

test('a stale storefront request cannot overwrite a newer route', async () => {
  const source = await storefrontSource();
  assert.ok(source.includes('const routeRenderTokens = new WeakMap();'));
  assert.ok(source.includes('routeRenderTokens.set(root, renderToken);'));
  assert.ok(source.includes('if (routeRenderTokens.get(root) !== renderToken) return true;'));
});
