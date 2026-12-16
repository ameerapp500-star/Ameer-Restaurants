import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('a successfully recorded order keeps the editable cart when handing off to WhatsApp', async () => {
  const source = await readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');
  const submitAt = source.indexOf('const order=await submitGuestOrder(');
  const persistAt = source.indexOf('persistCheckout();', submitAt);
  const whatsappAt = source.indexOf('window.location.assign(url)', submitAt);

  assert.notEqual(submitAt, -1, 'guest order submission exists');
  assert.notEqual(persistAt, -1, 'cart is persisted after server confirmation');
  assert.notEqual(whatsappAt, -1, 'WhatsApp handoff exists');
  assert.ok(persistAt > submitAt && persistAt < whatsappAt, 'editable cart is saved before WhatsApp handoff');
  assert.doesNotMatch(source.slice(submitAt, whatsappAt), /cart\\.clear\\(\\)|removeItem\\(checkoutStorageKey\\)/);
});

test('only the cart and idempotency key are persisted, never customer details', async () => {
  const source = await readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');

  assert.match(source, /let savedCheckout = null/);
  assert.doesNotMatch(source, /savedCheckout\\?\\.details/);
  assert.match(source, /Persist the cart only\\. Customer details must never survive/);
  assert.match(source, /checkoutForm\\.reset\\(\\)/);
  assert.match(source, /field\\.defaultValue = ''/);
});

test('failed order submission keeps the checkout details and cart', async () => {
  const source = await readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');
  const submitAt = source.indexOf('const order=await submitGuestOrder(');
  const catchAt = source.indexOf('}catch(error){result.textContent=', submitAt);
  const failureHandler = source.slice(catchAt, source.indexOf('finally{button.disabled=false;}', catchAt));

  assert.notEqual(submitAt, -1);
  assert.notEqual(catchAt, -1);
  assert.doesNotMatch(failureHandler, /cart\\.clear\\(\\)|form\\.reset\\(\\)|removeItem\\(checkoutStorageKey\\)/);
});

test('editing the preserved cart clears its idempotency key so a revised order can be placed', async () => {
  const source = await readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');

  assert.match(source, /if\\(add\\)\\{pendingOrderKey=null/);
  assert.match(source, /if\\(plus\\)\\{pendingOrderKey=null/);
  assert.match(source, /if\\(minus\\)\\{pendingOrderKey=null/);
  assert.match(source, /if\\(remove\\)\\{pendingOrderKey=null/);
});

test('the cart is persisted with its idempotency key for safe retry after returning from WhatsApp', async () => {
  const source = await readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');

  assert.match(source, /JSON\\.stringify\\(\\{ cart: \\[\\.\\.\\.cart\\.entries\\(\\)\\], idempotencyKey: pendingOrderKey \\}\\)/);
  assert.match(source, /persistCheckout\\(\\);\\s*renderCart\\(\\);\\s*const lines=/);
});

test('checkout fields block silent browser autofill until the customer focuses each field', async () => {
  const source = await readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');

  assert.match(source, /name="customer_name" autocomplete="new-password" readonly/);
  assert.match(source, /name="customer_phone" type="tel" autocomplete="new-password" readonly/);
  assert.match(source, /name="delivery_address" autocomplete="off" readonly/);
  assert.match(source, /name="notes" autocomplete="off" readonly/);
  assert.match(source, /checkoutForm\.querySelectorAll\\('input\\[name\\], textarea\\[name\\]'\\)/);
  assert.match(source, /field\\.addEventListener\\('focus', \\(\\) => \\{ field\\.removeAttribute\\('readonly'\\); \\}\\)/);
});

test('a stale storefront request cannot overwrite a newer route rendered into the same root', async () => {
  const source = await readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');
  assert.match(source, /const routeRenderTokens = new WeakMap\\(\\)/);
  assert.match(source, /routeRenderTokens\\.set\\(root, renderToken\\)/);
  assert.match(source, /const data = await getPublicStorefront\\(client, slug, \\{ preview \\}\\);\\s*\\/\\/ A slower previous route must never replace a newer restaurant already rendered in this root\\.\\s*if \\(routeRenderTokens\\.get\\(root\\) !== renderToken\\) return true;/);
  assert.match(source, /catch \\(error\\) \\{\\s*if \\(routeRenderTokens\\.get\\(root\\) !== renderToken\\) return true;/);
});
