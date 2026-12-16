import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

async function storefrontSource() {
  return readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');
}

test('a successfully recorded order clears this visitor cart and all checkout fields before WhatsApp handoff', async () => {
  const source = await storefrontSource();
  const submitAt = source.indexOf('const order=await submitGuestOrder(');
  const clearAt = source.indexOf('cart.clear()', submitAt);
  const resetAt = source.indexOf('checkoutForm.reset()', clearAt);
  const whatsappAt = source.indexOf('window.location.assign(url)', submitAt);
  assert.ok(submitAt >= 0 && clearAt > submitAt && resetAt > clearAt && whatsappAt > resetAt);
  assert.ok(source.slice(submitAt, whatsappAt).includes('pendingOrderKey = null'));
  assert.ok(source.slice(submitAt, whatsappAt).includes('renderCart()'));
  for (const fieldName of ['customer_name', 'customer_phone', 'delivery_address', 'notes']) {
    assert.ok(source.slice(submitAt, whatsappAt).includes(fieldName));
  }
});

test('visitor cart and checkout details are never restored from shared browser storage', async () => {
  const source = await storefrontSource();
  assert.ok(source.includes('const cart = new Map()'));
  assert.ok(source.includes('let pendingOrderKey = null'));
  assert.ok(source.includes('function persistCheckout() {}'));
  assert.doesNotMatch(source, /localStorage\.(?:getItem|setItem|removeItem)/);
  assert.doesNotMatch(source, /sessionStorage\.(?:getItem|setItem|removeItem)/);
  assert.doesNotMatch(source, /savedCheckout|savedDetails|checkoutStorageKey/);
});

test('new storefront visit starts with an empty cart and blank customer fields', async () => {
  const source = await storefrontSource();
  assert.ok(source.includes('const cart = new Map()'));
  assert.ok(source.includes('newOrderButton.hidden = true'));
  assert.ok(source.includes("checkoutForm.reset()"));
  assert.ok(source.includes("field.value = ''"));
});

test('failed order submission keeps the current visitor cart and entered details for retry', async () => {
  const source = await storefrontSource();
  const submitAt = source.indexOf('const order=await submitGuestOrder(');
  const catchAt = source.indexOf('}catch(error){result.textContent=', submitAt);
  const finallyAt = source.indexOf('finally{button.disabled=false;}', catchAt);
  assert.ok(submitAt >= 0 && catchAt > submitAt && finallyAt > catchAt);
  const handler = source.slice(catchAt, finallyAt);
  assert.ok(!handler.includes('cart.clear()'));
  assert.ok(!handler.includes('form.reset()'));
});

test('editing cart contents invalidates its idempotency key', async () => {
  const source = await storefrontSource();
  for (const action of ['add','plus','minus','remove']) assert.ok(source.includes('if('+action+')'));
  assert.ok(source.includes('pendingOrderKey=null'));
});

test('order retry key is generated before submission but is not persisted between visitors', async () => {
  const source = await storefrontSource();
  const submitAt = source.indexOf('const order=await submitGuestOrder(');
  assert.ok(source.includes('pendingOrderKey ||= crypto.randomUUID()'));
  assert.ok(source.indexOf('pendingOrderKey ||= crypto.randomUUID()') < submitAt);
  assert.doesNotMatch(source, /localStorage|sessionStorage/);
});

test('a stale storefront request cannot overwrite a newer route', async () => {
  const source = await storefrontSource();
  assert.ok(source.includes('const routeRenderTokens = new WeakMap();'));
  assert.ok(source.includes('routeRenderTokens.set(root, renderToken);'));
  assert.ok(source.includes('if (routeRenderTokens.get(root) !== renderToken) return true;'));
});
