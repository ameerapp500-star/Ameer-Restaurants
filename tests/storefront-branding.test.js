import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('restaurant brand colors are applied on top of every supported storefront palette', async () => {
  const service = await readFile(new URL('../src/lib/restaurant-service.js', import.meta.url), 'utf8');
  const storefront = await readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');
  const styles = await readFile(new URL('../src/lib/storefront.css', import.meta.url), 'utf8');
  assert.match(storefront, /--restaurant-primary:\$\{safeColor\(restaurant\.brand_primary/);
  assert.match(storefront, /--restaurant-accent:\$\{safeColor\(restaurant\.brand_accent/);
  for (const id of ['signature','minimal','vibrant','modern','classic','luxury','rustic','fresh']) {
    assert.ok(service.includes("id: '" + id + "'"));
    assert.ok(styles.includes('data-template="' + id + '"'));
  }
  const themedStyles = styles.slice(styles.indexOf('[data-template="signature"]'));
  assert.match(themedStyles, /var\(--restaurant-primary,var\(--theme-primary\)\)/);
  assert.match(themedStyles, /var\(--restaurant-accent,var\(--theme-accent\)\)/);
});

test('custom restaurant colors are validated as six-digit hex values before saving', async () => {
  const service = await readFile(new URL('../src/lib/restaurant-service.js', import.meta.url), 'utf8');
  assert.match(service, /const HEX_COLOR = \/\^#\[0-9a-fA-F\]\{6\}\$\//);
  assert.match(service, /!HEX_COLOR\\.test\\(brandPrimary\\) \\|\\| !HEX_COLOR\\.test\\(brandAccent\\)/);
});
