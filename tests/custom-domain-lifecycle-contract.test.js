import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const [registry, edge, dashboard, docs] = await Promise.all([
  read('../supabase/migrations/20261215120443_restaurant_custom_domains.sql'),
  read('../supabase/functions/restaurant-domains/index.ts'),
  read('../src/lib/dashboard-ui.js'),
  read('../docs/CUSTOM_DOMAINS.md')
]);

test('domain registration is owner-only, plan-gated, normalized and unique per hostname', () => {
  assert.match(registry, /has_restaurant_role\(p_restaurant_id, array\['owner'\]/);
  assert.match(registry, /s\.status in \('trialing','active'\)/);
  assert.match(registry, /p\.custom_domain_enabled = true/);
  assert.match(registry, /hostname text not null unique/);
  assert.match(registry, /v_hostname := lower\(trim\(p_hostname\)\)/);
  assert.match(registry, /v_token := encode\(extensions\.gen_random_bytes\(24\), 'hex'\)/);
  assert.match(registry, /status = 'pending_verification',[\s\S]*?verification_token = excluded\.verification_token,[\s\S]*?verified_at = null/);
});

test('only the service role can mark a hostname verified after the current plan entitlement is checked', () => {
  assert.match(registry, /revoke all on function public\.mark_restaurant_domain_verified[\s\S]*?from public, anon, authenticated/);
  assert.match(registry, /grant execute on function public\.mark_restaurant_domain_verified[\s\S]*?to service_role/);
  assert.match(registry, /s\.status in \('trialing','active'\)[\s\S]*?p\.custom_domain_enabled = true/);
});

test('domain verification authenticates the owner and compares the exact TXT token before calling the privileged RPC', () => {
  assert.match(edge, /request\.headers\.get\("origin"\) !== allowedOrigin/);
  assert.match(edge, /auth\.auth\.getUser\(token\)/);
  assert.match(edge, /membership\.data\?\.role !== "owner"/);
  assert.match(edge, /type=TXT/);
  assert.match(edge, /value === domain\.verification_token/);
  assert.match(edge, /service\.rpc\("mark_restaurant_domain_verified"/);
});

test('dashboard never presents DNS ownership verification as an active hosted storefront', () => {
  assert.match(dashboard, /تم إثبات ملكية الدومين\. ربط الاستضافة وإصدار شهادة HTTPS لم يُفعّلا بعد/);
  assert.match(dashboard, /تفعيل الاستضافة يحتاج إعداد مزود الاستضافة/);
  assert.match(docs, /verified.*does NOT mean the restaurant website is already served/i);
  assert.match(docs, /managed TLS/i);
});
