import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('storefront CORS allowlist accepts only the official Cloudflare Pages project hosts', async () => {
  const source = await readFile(new URL('../supabase/functions/public-storefront/index.ts', import.meta.url), 'utf8');
  assert.match(source, /\^https:\\\/\\\/(?:\[a-f0-9\]\{8\}\\\.\)\?ameer-restaurants\\\.pages\\\.dev\$/);
  assert.match(source, /ameer-restaurants-\[a-z0-9-\]\+-ameer-restaurants\\\.vercel\\\.app/);
  assert.match(source, /Origin not allowed/);
});

test('draft storefront preview still requires a valid signed-in restaurant member', async () => {
  const source = await readFile(new URL('../supabase/functions/public-storefront/index.ts', import.meta.url), 'utf8');
  assert.match(source, /restaurant\.status !== "draft" \|\| body\.preview !== true/);
  assert.match(source, /db\.auth\.getUser\(bearer\)/);
  assert.match(source, /from\("restaurant_members"\)/);
});
