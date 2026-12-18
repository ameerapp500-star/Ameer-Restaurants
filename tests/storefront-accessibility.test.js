import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../src/lib/storefront.css', import.meta.url), 'utf8');

test('checkout modal exposes dialog semantics and an accessible title', () => {
  assert.match(source, /id="storeCartModal" role="dialog" aria-modal="true" aria-labelledby="storeCartTitle"/);
  assert.match(source, /<h2 id="storeCartTitle">سلة الطلب<\/h2>/);
});

test('opening checkout moves focus into the dialog and closing returns focus to its opener', () => {
  assert.match(source, /function openCart\(trigger\)[\s\S]*?cartModal\.hidden = false;[\s\S]*?storeCloseCart'\)\.focus\(\)/);
  assert.match(source, /function closeCart\(\)[\s\S]*?cartModal\.hidden = true;[\s\S]*?cartOpener\?\.focus\(\)/);
});

test('checkout dialog supports Escape and keeps keyboard focus inside while tabbing', () => {
  assert.match(source, /cartModal\.addEventListener\('keydown',[\s\S]*?event\.key==='Escape'[\s\S]*?event\.key!=='Tab'[\s\S]*?event\.shiftKey/);
  assert.match(source, /first\.focus\(\)/);
  assert.match(source, /last\.focus\(\)/);
});

test('storefront interactive controls have a visible keyboard focus indicator', () => {
  assert.match(css, /\.restaurant-site :is\(a,button,input,textarea,select\):focus-visible\{outline:2px solid/);
});
