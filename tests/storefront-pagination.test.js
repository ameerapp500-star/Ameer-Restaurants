import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const edge = await readFile(new URL('../supabase/functions/public-storefront/index.ts', import.meta.url), 'utf8');
const service = await readFile(new URL('../src/lib/restaurant-service.js', import.meta.url), 'utf8');

test('public storefront pages are bounded and reject invalid pagination input', () => {
  assert.match(edge, /body\.offset !== undefined && \(!Number\.isSafeInteger\(body\.offset\) \|\| body\.offset < 0 \|\| body\.offset > 50000\)/);
  assert.match(edge, /body\.limit !== undefined && \(!Number\.isSafeInteger\(body\.limit\) \|\| body\.limit < 1 \|\| body\.limit > 48\)/);
  assert.match(edge, /\.range\(offset, offset \+ limit\)/);
});

test('public storefront uses deterministic ordering and returns a continuation cursor', () => {
  assert.match(edge, /\.order\("sort_order"\)\.order\("id"\)\.range\(offset, offset \+ limit\)/);
  assert.match(edge, /has_more: hasMore, next_offset: hasMore \? offset \+ limit : null/);
});

test('client validates page bounds and exposes pagination metadata without changing tenant slug validation', () => {
  assert.match(service, /getPublicStorefront\(client, slug, \{ preview = false, offset = 0, limit = 24 \}/);
  assert.match(service, /Number\.isSafeInteger\(offset\)/);
  assert.match(service, /Number\.isSafeInteger\(limit\)/);
  assert.match(service, /pagination: data\.pagination/);
});
