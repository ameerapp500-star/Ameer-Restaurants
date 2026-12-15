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
