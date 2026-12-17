import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const [processor, storefront, storageBase, storageHardening] = await Promise.all([
  read('../supabase/functions/process-restaurant-image/index.ts'),
  read('../supabase/functions/public-storefront/index.ts'),
  read('../supabase/migrations/20261215120412_private_restaurant_storage.sql'),
  read('../supabase/migrations/20261215120516_align_storage_staff_permissions.sql'),
]);

test('image processor allows only configured and known Pages origins, with POST and a bearer session', () => {
  assert.match(processor, /configuredOrigins = \(Deno\.env\.get\("IMAGE_PROCESSOR_ALLOWED_ORIGIN"\) \|\| ""\)/);
  assert.match(processor, /allowedOrigins\.has\(origin\)/);
  assert.match(processor, /new URL\(origin\)/);
  assert.match(processor, /ameer-restaurants.*pages.*dev/);
  assert.match(processor, /storefront-olive-refresh\.ameer-restaurants\.pages\.dev/);
  assert.match(processor, /corsHeadersFor\(origin\)/);
  assert.match(processor, /request\.method !== "POST"/);
  assert.match(processor, /authorization\.match\(\/\^Bearer\\s\+\(\.\+\)\$\/i\)/);
  assert.match(processor, /db\.auth\.getUser\(tokenMatch\[1\]\)/);
});

test('image processor authorizes roles from the database and binds menu images to the tenant', () => {
  assert.match(processor, /from\("restaurant_members"\)[\s\S]*?eq\("restaurant_id", restaurantId\)[\s\S]*?eq\("user_id", authData\.user\.id\)/);
  assert.match(processor, /kind === "menu-item" \? \["owner", "manager", "editor"\] : \["owner", "manager"\]/);
  assert.match(processor, /rowQuery = rowQuery\.eq\("restaurant_id", restaurantId\)/);
});

test('image processor bounds bytes and pixels, validates signatures, and normalizes output', () => {
  assert.match(processor, /MAX_UPLOAD_BYTES = 5 \* 1024 \* 1024/);
  assert.match(processor, /MAX_REQUEST_BYTES/);
  assert.match(processor, /MAX_PIXELS/);
  assert.match(processor, /header\.type !== file\.type/);
  assert.match(processor, /Image\.decode\(imageBytes\)/);
  assert.match(processor, /encodeWebP\(/);
  assert.match(processor, /crypto\.randomUUID\(\)/);
});

test('image processor uses compare-and-swap before replacing an image pointer', () => {
  assert.match(processor, /previousPath === null[\s\S]*?updateQuery\.is\(column, null\)[\s\S]*?updateQuery\.eq\(column, previousPath\)/);
  assert.match(processor, /if \(updateError \|\| !updated\)/);
  assert.match(processor, /previousPath !== null && allowedPreviousPath\(previousPath, restaurantId, kind, menuItemId\)/);
});

test('private storage bucket is restricted to supported image formats and scoped membership reads', () => {
  assert.match(storageBase, /values \('restaurant-assets', 'restaurant-assets', false/);
  assert.match(storageBase, /file_size_limit, allowed_mime_types/);
  assert.match(storageBase, /restaurant members read own assets[\s\S]*?public\.is_restaurant_member/);
});

test('browser storage uploads and updates are disabled; deletes remain role-scoped', () => {
  assert.match(storageHardening, /drop policy if exists "restaurant members upload own assets"/);
  assert.match(storageHardening, /drop policy if exists "restaurant members update own assets"/);
  assert.match(storageHardening, /for delete to authenticated/);
  assert.match(storageHardening, /array\['owner','manager'\]/);
  assert.match(storageHardening, /array\['editor'\]/);
});

test('draft storefront previews require a signed-in restaurant member', () => {
  assert.match(storefront, /restaurant\.status !== "draft" \|\| body\.preview !== true/);
  assert.match(storefront, /db\.auth\.getUser\(bearer\)/);
  assert.match(storefront, /from\("restaurant_members"\)[\s\S]*?eq\("restaurant_id", restaurant\.id\)[\s\S]*?eq\("user_id", authData\.user\.id\)/);
});

test('public storefront requires a current subscription and exposes only visible menu data', () => {
  assert.match(storefront, /restaurant_has_current_subscription/);
  assert.match(storefront, /entitlement\.data !== true/);
  assert.match(storefront, /eq\("is_visible", true\)/);
  assert.match(storefront, /neq\("status", "hidden"\)/);
  assert.match(storefront, /createSignedUrls\(uniquePaths, 3600\)/);
  assert.match(storefront, /path\.startsWith\(restaurant\.id \+ "\/"\)/);
  assert.match(storefront, /delete \(publicRestaurant as any\)\.logo_path/);
  assert.match(storefront, /delete \(result as any\)\.image_path/);
});
