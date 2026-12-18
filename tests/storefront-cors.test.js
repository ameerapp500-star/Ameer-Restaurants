import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('storefront CORS allowlist accepts only the official Cloudflare Pages project hosts', async () => {
  const source = await readFile(new URL('../supabase/functions/public-storefront/index.ts', import.meta.url), 'utf8');
  assert.ok(source.includes('(?:[a-f0-9]{8}\\.)?ameer-restaurants\\.pages\\.dev'));
  assert.ok(source.includes('ameer-restaurants-[a-z0-9-]+-ameer-restaurants\\.vercel\\.app'));
  assert.ok(source.includes('https://ameer-restaurants.vercel.app'));
  assert.ok(source.includes('Origin not allowed'));
});

test('order CORS allowlist accepts official Cloudflare Pages hosts', async () => {
  const source = await readFile(new URL('../supabase/functions/submit-order/index.ts', import.meta.url), 'utf8');
  assert.ok(source.includes('(?:[a-f0-9]{8}\\.)?ameer-restaurants\\.pages\\.dev'));
  assert.ok(source.includes('ameer-restaurants-[a-z0-9-]+-ameer-restaurants\\.vercel\\.app'));
});

test('draft storefront preview still requires a valid signed-in restaurant member', async () => {
  const source = await readFile(new URL('../supabase/functions/public-storefront/index.ts', import.meta.url), 'utf8');
  assert.ok(source.includes('restaurant.status !== "draft" || body.preview !== true'));
  assert.ok(source.includes('db.auth.getUser(bearer)'));
  assert.ok(source.includes('from("restaurant_members")'));
});
