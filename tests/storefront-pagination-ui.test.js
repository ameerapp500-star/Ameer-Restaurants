import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const ui = await readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');

test('storefront exposes a load-more control only when the server reports another page', () => {
  assert.match(ui, /id="storeLoadMoreWrap"[^>]*\$\{data\.pagination\?\.has_more \? "" : "hidden"\}/);
  assert.match(ui, /getPublicStorefront\(client, slug, \{ preview, offset: nextOffset, limit: 24 \}\)/);
});

test('load-more appends only unseen items to their tenant category and preserves the cart item map', () => {
  assert.match(ui, /if \(itemMap\.has\(item\.id\)\) continue/);
  assert.match(ui, /itemMap\.set\(item\.id, item\)/);
  assert.match(ui, /section\.querySelector\('\.store-items'\)\.insertAdjacentHTML\('beforeend', renderItemCard\(item, category\)\)/);
  assert.match(ui, /routeRenderTokens\.get\(root\) !== renderToken/);
});

test('pagination control reports loading, completion and retryable failures accessibly', () => {
  assert.match(ui, /role="status" aria-live="polite"/);
  assert.match(ui, /جارٍ تحميل المزيد/);
  assert.match(ui, /تعذر تحميل المزيد\. حاول مرة أخرى/);
  assert.match(ui, /وصلت إلى نهاية قائمة الطعام/);
});

test('categories first encountered on later pages receive a matching jump card', () => {
  assert.match(ui, /A category may first appear on a later page/);
  assert.match(ui, /root\.querySelector\('\.store-category-grid'\)\.append\(card\)/);
  assert.match(ui, /title\.textContent = category\.name/);
});
