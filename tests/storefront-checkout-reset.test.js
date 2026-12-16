import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

async function storefrontSource() {
  return readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');
}

test('a successfully recorded order clears the cart while preserving customer details before WhatsApp handoff', async () => {
  const source = await storefrontSource();
  const submitAt = source.indexOf('const order=await submitGuestOrder(');
  const clearAt = source.indexOf('cart.clear()', submitAt);
  const persistAt = source.indexOf('persistCheckout();', clearAt);
  const whatsappAt = source.indexOf('window.location.assign(url)', submitAt);
  assert.ok(submitAt >= 0 && clearAt > submitAt && persistAt > clearAt && whatsappAt > persistAt);
  assert.ok(!source.slice(submitAt, whatsappAt).includes('checkoutForm.reset()'));
  const detailsAt = source.indexOf('const details=Object.fromEntries(new FormData(form))');
  assert.ok(detailsAt >= 0 && detailsAt < submitAt);
  assert.ok(source.slice(submitAt, whatsappAt).includes('hasSubmittedOrder = false'));
});

test('checkout persistence stores cart, retry key, customer details and submitted-order state', async () => {
  const source = await storefrontSource();
  assert.ok(source.includes('let savedCheckout = null'));
  assert.ok(source.includes('const customerDetails = form ? Object.fromEntries(new FormData(form)) : {}'));
  assert.ok(source.includes('JSON.stringify({ cart: [...cart.entries()], idempotencyKey: pendingOrderKey, customerDetails, hasSubmittedOrder })'));
  assert.ok(source.includes('savedCheckout?.customerDetails || {}'));
  assert.ok(source.includes('field.value = savedDetails[fieldName]'));
});

test('customer details remain after WhatsApp return and a separate new-order action clears all previous data', async () => {
  const source = await storefrontSource();
  assert.ok(source.includes('const newOrderButton = root.querySelector(\'#storeNewOrder\')'));
  assert.ok(source.includes('newOrderButton.hidden = !hasSubmittedOrder'));
  const resetAt = source.indexOf('newOrderButton.addEventListener(\'click\'');
  assert.ok(resetAt >= 0);
  const resetEnd = source.indexOf('});', resetAt);
  const handler = source.slice(resetAt, resetEnd);
  assert.ok(handler.includes('cart.clear()'));
  assert.ok(handler.includes('pendingOrderKey = null'));
  assert.ok(handler.includes('hasSubmittedOrder = false'));
  assert.ok(handler.includes('checkoutForm.reset()'));
  for (const fieldName of ['customer_name', 'customer_phone', 'delivery_address', 'notes']) {
    assert.ok(handler.includes(fieldName));
  }
  assert.ok(handler.includes('localStorage.removeItem(checkoutStorageKey)'));
  assert.ok(handler.includes('persistCheckout()'));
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
  assert.ok(source.includes('JSON.stringify({ cart: [...cart.entries()], idempotencyKey: pendingOrderKey, customerDetails, hasSubmittedOrder })'));
  assert.ok(source.includes('persistCheckout();'));
});

test('a stale storefront request cannot overwrite a newer route', async () => {
  const source = await storefrontSource();
  assert.ok(source.includes('const routeRenderTokens = new WeakMap();'));
  assert.ok(source.includes('routeRenderTokens.set(root, renderToken);'));
  assert.ok(source.includes('if (routeRenderTokens.get(root) !== renderToken) return true;'));
});
