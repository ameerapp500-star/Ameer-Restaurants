import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const [redirects, headers, cloudflare, vercel, packageJson] = await Promise.all([
  read('../public/_redirects'),
  read('../public/_headers'),
  read('../docs/CLOUDFLARE_PAGES_DEPLOYMENT.md'),
  read('../docs/VERCEL_DEPLOYMENT.md'),
  read('../package.json')
]);

test('Cloudflare Pages serves direct SPA routes through the Vite entry point', () => {
  assert.equal(redirects.trim(), '/* /index.html 200');
  assert.equal(JSON.parse(packageJson).scripts.build, 'vite build');
  assert.match(cloudflare, /Build output directory: `dist`/);
});

test('static hosting sends baseline browser security headers and avoids stale HTML caching', () => {
  for (const header of ['X-Content-Type-Options: nosniff', 'X-Frame-Options: DENY', 'Referrer-Policy: no-referrer', 'Permissions-Policy: camera=(), microphone=(), geolocation=()']) {
    assert.ok(headers.includes(header), `missing header: ${header}`);
  }
  assert.match(headers, /\/index\.html\s+Cache-Control: no-cache/);
  assert.match(headers, /\/assets\/\*\s+Cache-Control: public, max-age=31536000, immutable/);
});

test('Cloudflare preview instructions keep production on main and prohibit privileged frontend keys', () => {
  assert.match(cloudflare, /Set `main` as the production branch/);
  assert.match(cloudflare, /storefront-olive-refresh.*as production/);
  assert.match(cloudflare, /service_role.*secret API keys.*database passwords/);
  assert.match(cloudflare, /Preview environment only/);
  assert.match(cloudflare, /does not create a Cloudflare account.*or deploy a site/);
});

test('Vercel Hobby is documented as a development preview rather than commercial production hosting', () => {
  assert.match(vercel, /personal\/non-commercial use only/);
  assert.match(vercel, /not an approved production host/);
});
