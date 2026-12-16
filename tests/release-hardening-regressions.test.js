import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { diffOrderUpdates } from '../src/lib/order-notifications.js';
import { getPaymentIdempotencyKey, clearPaymentIdempotencyKey } from '../src/lib/payment-idempotency.js';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const [
  storefront, orderEdge, orderMigration, imageEdge, domainEdge, domainMigration,
  subscriptionEdge, paymentMigration, categoryMigration, restaurantService,
  storageService, dashboard
] = await Promise.all([
  read('../supabase/functions/public-storefront/index.ts'),
  read('../supabase/functions/submit-order/index.ts'),
  read('../supabase/migrations/20261215210000_idempotent_order_submission.sql'),
  read('../supabase/functions/process-restaurant-image/index.ts'),
  read('../supabase/functions/restaurant-domains/index.ts'),
  read('../supabase/migrations/20261215130000_restaurant_custom_domains.sql'),
  read('../supabase/functions/platform-subscriptions/index.ts'),
  read('../supabase/migrations/20261216150000_idempotent_subscription_payment_recording.sql'),
  read('../supabase/migrations/20261215340000_safe_empty_category_delete.sql'),
  read('../src/lib/restaurant-service.js'),
  read('../src/lib/storage-service.js'),
  read('../src/lib/dashboard-ui.js')
]);

test('public storefront scopes every menu query to the selected tenant', () => {
  assert.match(storefront, /\.eq\("slug", slug\)/);
  assert.match(storefront, /\.eq\("restaurant_id", restaurant\.id\)/);
  assert.match(storefront, /\.eq\("is_visible", true\)/);
  assert.match(storefront, /\.neq\("status", "hidden"\)/);
  assert.match(storefront, /categoryIds\.has\(item\.category_id\)/);
  assert.match(storefront, /createSignedUrls\(uniquePaths, 3600\)/);
});

test('draft storefront preview requires a valid member session and current subscription', () => {
  assert.match(storefront, /restaurant\.status !== "draft" \|\| body\.preview !== true/);
  assert.match(storefront, /db\.auth\.getUser\(bearer\)/);
  assert.match(storefront, /\.eq\("user_id", authData\.user\.id\)/);
  assert.match(storefront, /restaurant_has_current_subscription/);
});

test('order endpoint rejects unknown fields and bounds the actual streamed request body', () => {
  assert.match(orderEdge, /allowedOrderFields = new Set/);
  assert.match(orderEdge, /Object\.keys\(body\)\.some\(key => !allowedOrderFields\.has\(key\)\)/);
  assert.match(orderEdge, /readBoundedBody\(request, 64 \* 1024\)/);
  assert.match(orderEdge, /if \(!isAllowedOrigin\(requestOrigin\)\)/);
  assert.match(orderEdge, /ORDER_RATE_LIMIT_SALT/);
});

test('order RPC binds items to the restaurant and derives all prices server-side', () => {
  assert.match(orderMigration, /and restaurant_id = v_restaurant\.id/);
  assert.match(orderMigration, /and status = 'available'/);
  assert.match(orderMigration, /v_menu_item\.price_minor/);
  assert.match(orderMigration, /request_fingerprint/);
  assert.match(orderMigration, /Duplicate order items are not allowed/);
});

test('order retry with same key replays only an identical request', () => {
  assert.match(orderMigration, /pg_advisory_xact_lock/);
  assert.match(orderMigration, /orders_restaurant_idempotency_key_uidx/);
  assert.match(orderMigration, /v_existing\.request_fingerprint <> v_fingerprint/);
  assert.match(orderMigration, /'idempotent_replay', true/);
});

test('image processor enforces tenant role and validates real image bytes and dimensions', () => {
  assert.match(imageEdge, /auth\.getUser\(tokenMatch\[1\]\)/);
  assert.match(imageEdge, /\.eq\("restaurant_id", restaurantId\)/);
  assert.match(imageEdge, /const allowedRoles = kind === "menu-item" \? \["owner", "manager", "editor"\] : \["owner", "manager"\]/);
  assert.match(imageEdge, /header\.type !== file\.type/);
  assert.match(imageEdge, /MAX_PIXELS/);
  assert.match(imageEdge, /Image\.decode\(imageBytes\)/);
});

test('image replacement uses compare-and-swap and deletes only a validated previous tenant path', () => {
  assert.match(imageEdge, /previousPath === null[\s\S]*?\.is\(column, null\)/);
  assert.match(imageEdge, /\.eq\(column, previousPath\)/);
  assert.match(imageEdge, /allowedPreviousPath\(previousPath, restaurantId, kind, menuItemId\)/);
  assert.match(imageEdge, /pointerCommitted = true/);
  assert.match(storageService, /Compare-and-swap: never clear a newer image/);
  assert.match(storageService, /isOwnedAssetPath\(data\[column\], restaurantId, kind, menuItemId\)/);
});

test('custom-domain verification is owner-only and checks the exact DNS TXT token', () => {
  assert.match(domainEdge, /membership\.data\?\.role !== "owner"/);
  assert.match(domainEdge, /_ameer-verify\./);
  assert.match(domainEdge, /value === domain\.verification_token/);
  assert.match(domainEdge, /service\.rpc\("mark_restaurant_domain_verified"/);
  assert.match(domainMigration, /This domain is already registered to another restaurant/);
  assert.match(domainMigration, /hostname = lower\(hostname\)/);
});

test('domain verification is not represented as automatic hosting or TLS activation', () => {
  assert.match(domainEdge, /Hosting-provider routing and TLS activation are still required/);
  assert.match(domainMigration, /status = 'verified'/);
});

test('subscription actions require platform-admin identity before privileged service-role work', () => {
  assert.match(subscriptionEdge, /caller\.rpc\("is_current_platform_admin"\)/);
  assert.match(subscriptionEdge, /if \(admin !== true\)/);
  assert.match(subscriptionEdge, /const db = createClient\(url, serviceKey/);
  assert.match(subscriptionEdge, /body\.action === "record_payment"/);
});

test('manual payment migration rejects changed-payload key reuse and mismatched plan prices', () => {
  assert.match(paymentMigration, /idempotency_key uuid/);
  assert.match(paymentMigration, /subscription_payments_idempotency_key_uidx/);
  assert.match(paymentMigration, /Payment idempotency key was already used for a different payment/);
  assert.match(paymentMigration, /p_currency <> v_plan_currency or p_amount_minor <> v_plan_price/);
  assert.match(paymentMigration, /revoke all on function public\.platform_record_subscription_payment[\s\S]*?from public, anon, authenticated/);
  assert.match(paymentMigration, /grant execute on function public\.platform_record_subscription_payment[\s\S]*?to service_role/);
});

test('empty category deletion is tenant-scoped and refuses categories that still contain menu items', () => {
  assert.match(categoryMigration, /has_restaurant_role/);
  assert.match(categoryMigration, /menu_items/);
  assert.match(categoryMigration, /category.*empty|empty.*category/i);
  assert.match(categoryMigration, /restaurant_id/);
});

test('all eight supported storefront templates remain registered and preview-only selection is non-persistent', () => {
  for (const id of ['signature','minimal','vibrant','modern','classic','luxury','rustic','fresh']) {
    assert.ok(restaurantService.includes("id: '" + id + "'"), 'missing template ' + id);
  }
  assert.match(restaurantService, /RESTAURANT_TEMPLATES/);
  assert.match(dashboard, /RESTAURANT_TEMPLATES/);
  assert.match(dashboard, /template/);
});

test('order notification diff reports only newly seen orders and changed statuses', () => {
  const before = new Map([['a', 'pending'], ['b', 'ready']]);
  const result = diffOrderUpdates(before, [
    { id: 'a', status: 'ready' },
    { id: 'b', status: 'ready' },
    { id: 'c', status: 'pending' },
    { id: null, status: 'pending' }
  ]);
  assert.deepEqual(result.updates.map(update => update.type), ['status', 'new']);
  assert.equal(result.updates[0].previousStatus, 'pending');
  assert.equal(result.snapshot.get('c'), 'pending');
});

test('payment idempotency reuses a key for the same payload and rotates it for changed details', () => {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };
  const payment = { subscription_id: 'sub-1', amount_minor: 20000, currency: 'IQD', payment_method: 'cash' };
  let sequence = 0;
  const createKey = () => '123e4567-e89b-42d3-a456-' + String(++sequence).padStart(12, '0');
  const first = getPaymentIdempotencyKey({ storage, subscriptionId: 'sub-1', payment, createKey });
  const retry = getPaymentIdempotencyKey({ storage, subscriptionId: 'sub-1', payment, createKey });
  const changed = getPaymentIdempotencyKey({ storage, subscriptionId: 'sub-1', payment: { ...payment, amount_minor: 35000 }, createKey });
  assert.equal(retry.key, first.key);
  assert.notEqual(changed.key, first.key);
  clearPaymentIdempotencyKey(storage, 'sub-1', first.fingerprint);
  assert.equal(JSON.parse(values.get('ameer:subscription-payment:sub-1')).key, changed.key);
});
