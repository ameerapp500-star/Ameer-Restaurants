import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeRestaurantSlug,
  validateRestaurantSlug,
  getRestaurantSlugFromPath
} from '../src/lib/tenant.js';

test('normalizes restaurant names into stable URL slugs', () => {
  assert.equal(normalizeRestaurantSlug('  Café بغداد  '), 'cafe');
  assert.equal(normalizeRestaurantSlug('My   Food---Place'), 'my-food-place');
  assert.equal(normalizeRestaurantSlug('---A--B---'), 'a-b');
});

test('rejects short and reserved restaurant slugs', () => {
  assert.equal(validateRestaurantSlug('ab').valid, false);
  assert.equal(validateRestaurantSlug('dashboard').valid, false);
  assert.equal(validateRestaurantSlug('my-restaurant').valid, true);
});

test('extracts a restaurant slug only from the /r/:slug route', () => {
  assert.equal(getRestaurantSlugFromPath('/r/my-food-place'), 'my-food-place');
  assert.equal(getRestaurantSlugFromPath('/dashboard'), null);
  assert.equal(getRestaurantSlugFromPath('/r/Bad%20Slug'), 'bad-slug');
});

test('rejects ambiguous, nested, or encoded-separator restaurant paths', () => {
  assert.equal(getRestaurantSlugFromPath('/r/one/two'), null);
  assert.equal(getRestaurantSlugFromPath('//r/my-food-place'), null);
  assert.equal(getRestaurantSlugFromPath('/r/my%2Ffood'), null);
  assert.equal(getRestaurantSlugFromPath('/r/my%5Cfood'), null);
  assert.equal(getRestaurantSlugFromPath('/r/%E0%A4%A'), null);
});

test('rejects duplicate separators and non-canonical restaurant route shapes', () => {
  for (const path of ['/r//my-food-place', '/r///my-food-place', '/x/r/my-food-place', '/r/my-food-place/extra', '/r/.', '/r/..', 'r/my-food-place']) {
    assert.equal(getRestaurantSlugFromPath(path), null, path);
  }
  assert.equal(getRestaurantSlugFromPath('/r/my-food-place/'), 'my-food-place');
});
