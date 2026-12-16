import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('a successfully recorded order clears the previous checkout before WhatsApp opens', async () => {
  const source = await readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');
  const submitAt = source.indexOf('const order=await submitGuestOrder(');
  const clearAt = source.indexOf('localStorage.removeItem(checkoutStorageKey)', submitAt);
  const whatsappAt = source.indexOf('window.location.assign(url)', submitAt);

  assert.notEqual(submitAt, -1, 'guest order submission exists');
  assert.notEqual(clearAt, -1, 'successful order removes persisted checkout');
  assert.notEqual(whatsappAt, -1, 'WhatsApp handoff exists');
  assert.ok(clearAt > submitAt && clearAt < whatsappAt, 'checkout is cleared after server confirmation and before WhatsApp handoff');
  assert.match(source.slice(submitAt, whatsappAt), /cart\.clear\(\)/);
  assert.match(source.slice(submitAt, whatsappAt), /form\.reset\(\)/);
  assert.match(source.slice(submitAt, whatsappAt), /pendingOrderKey\s*=\s*null/);
});


test('legacy customer details are never restored or persisted on a later visit', async () => {
  const source = await readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');

  assert.match(source, /const savedCheckout = null|let savedCheckout = null/);
  assert.doesNotMatch(source, /savedCheckout\?\.details/);
  assert.match(source, /Persist the cart only\. Customer details must never survive/);
  assert.match(source, /checkoutForm\.reset\(\)/);
  assert.match(source, /field\.defaultValue = ''/);
  assert.match(source, /sessionStorage\.removeItem\(checkoutCompletedKey\)/);
  assert.match(source, /sessionStorage\.setItem\(checkoutCompletedKey, '1'\)/);
  assert.match(source, /window\.addEventListener\('pageshow'/);
  assert.match(source, /localStorage\.removeItem\(checkoutStorageKey\)/);
  assert.match(source, /cart\.clear\(\)/);
});

test('failed order submission keeps the checkout details and cart', async () => {
  const source = await readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');
  const submitAt = source.indexOf('const order=await submitGuestOrder(');
  const catchAt = source.indexOf('}catch(error){result.textContent=', submitAt);
  const failureHandler = source.slice(catchAt, source.indexOf('finally{button.disabled=false;}', catchAt));

  assert.notEqual(submitAt, -1);
  assert.notEqual(catchAt, -1);
  assert.doesNotMatch(failureHandler, /cart\.clear\(\)|form\.reset\(\)|removeItem\(checkoutStorageKey\)/);
});

test('a completed checkout is cleared when Android returns from WhatsApp without a pageshow event', async () => {
  const source = await readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');

  assert.match(source, /window\.addEventListener\('focus', clearCompletedCheckoutOnReturn\)/);
  assert.match(source, /document\.addEventListener\('visibilitychange'/);
  assert.match(source, /document\.visibilityState === 'visible'/);
  assert.match(source, /window\.setTimeout\(\(\) => \{/);
  assert.match(source, /field\.defaultValue = ''/);
});

test('checkout fields block silent browser autofill until the customer focuses each field', async () => {
  const source = await readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');

  assert.match(source, /name="customer_name" autocomplete="new-password" readonly/);
  assert.match(source, /name="customer_phone" type="tel" autocomplete="new-password" readonly/);
  assert.match(source, /name="delivery_address" autocomplete="off" readonly/);
  assert.match(source, /name="notes" autocomplete="off" readonly/);
  assert.match(source, /checkoutForm\.querySelectorAll\('input\[name\], textarea\[name\]'\)/);
  assert.match(source, /field\.addEventListener\('focus', \(\) => \{ field\.removeAttribute\('readonly'\); \}\)/);
});


test('a stale storefront request cannot overwrite a newer route rendered into the same root', async () => {
  const source = await readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');
  assert.match(source, /const routeRenderTokens = new WeakMap\(\)/);
  assert.match(source, /routeRenderTokens\.set\(root, renderToken\)/);
  assert.match(source, /const data = await getPublicStorefront\(client, slug, \{ preview \}\);\s*\/\/ A slower previous route must never replace a newer restaurant already rendered in this root\.\s*if \(routeRenderTokens\.get\(root\) !== renderToken\) return true;/);
  assert.match(source, /catch \(error\) \{\s*if \(routeRenderTokens\.get\(root\) !== renderToken\) return true;/);
});
