import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const [dashboard, restaurantService, categoryDelete, storage, imageProcessor, storefront, templateService] = await Promise.all([
  read('../src/lib/dashboard-ui.js'),
  read('../src/lib/restaurant-service.js'),
  read('../supabase/migrations/20261215120546_safe_empty_category_delete.sql'),
  read('../src/lib/storage-service.js'),
  read('../supabase/functions/process-restaurant-image/index.ts'),
  read('../src/lib/storefront.js'),
  read('../src/lib/restaurant-service.js')
]);

test('category delete action remains independently visible and is disabled only when populated and no destination exists', () => {
  assert.match(dashboard, /class="dash-category-delete-row"/);
  assert.match(dashboard, /data-category-delete="\$\{category\.id\}"/);
  assert.match(dashboard, /menu\.items\.some\(item=>item\.category_id===category\.id\)&&menu\.categories\.length<2/);
  assert.match(dashboard, /اختر قسماً بديلاً لنقل الوجبات إليه قبل حذف هذا القسم/);
});

test('category items are moved before deletion and partial failures preserve the remaining category', () => {
  const start = dashboard.indexOf("root.querySelectorAll('[data-category-delete]')");
  const end = dashboard.indexOf("root.querySelectorAll('[data-item-form]')", start);
  const flow = dashboard.slice(start, end);
  assert.ok(flow.indexOf('for(const item of categoryItems)') < flow.indexOf('await deleteMenuCategory'));
  assert.match(flow, /catch\(error\).*الوجبات التي نُقلت بالفعل بقيت محفوظة/);
  assert.match(categoryDelete, /where c\.id = p_category_id\s+and c\.restaurant_id = p_restaurant_id\s+for update/);
  assert.match(categoryDelete, /where i\.restaurant_id = p_restaurant_id\s+and i\.category_id = p_category_id/);
  assert.match(categoryDelete, /Move or delete all menu items before deleting this category/);
});

test('category deletion RPC is limited to authenticated restaurant members and tenant-scoped', () => {
  assert.match(categoryDelete, /has_restaurant_role\([\s\S]*?p_restaurant_id[\s\S]*?array\['owner','manager','editor'\]/);
  assert.match(categoryDelete, /delete from public\.menu_categories\s+where id = p_category_id\s+and restaurant_id = p_restaurant_id/);
  assert.match(categoryDelete, /revoke all on function public\.delete_empty_menu_category\(uuid, uuid\) from public, anon, authenticated/);
  assert.match(categoryDelete, /grant execute on function public\.delete_empty_menu_category\(uuid, uuid\) to authenticated/);
});

test('image deletion validates the exact tenant path and compare-and-swaps the database pointer first', () => {
  assert.match(storage, /isOwnedAssetPath\(data\[column\], restaurantId, kind, menuItemId\)/);
  assert.match(storage, /\.eq\(column, data\[column\]\)/);
  assert.ok(storage.indexOf('updateQuery.select') < storage.indexOf("storage.from('restaurant-assets').remove([data[column]])"));
  assert.match(storage, /if \(removeError\)[\s\S]*?restoreQuery/);
  assert.match(storage, /\.is\(column, null\)/);
});

test('image replacement never deletes an old asset unless the pointer commit succeeds and the path belongs to this tenant', () => {
  assert.match(imageProcessor, /if \(updateError \|\| !updated\)/);
  assert.match(imageProcessor, /pointerCommitted = true/);
  assert.match(imageProcessor, /if \(previousPath !== null && allowedPreviousPath\(previousPath, restaurantId, kind, menuItemId\)\)/);
  assert.match(imageProcessor, /if \(uploadedPath && !pointerCommitted\)/);
  assert.match(imageProcessor, /const bodyBuffer = new ArrayBuffer\(rawBody\.byteLength\)/);
  assert.match(imageProcessor, /new Uint8Array\(bodyBuffer\)\.set\(rawBody\)/);
  assert.match(imageProcessor, /new Response\(bodyBuffer,[\s\S]*?\.formData\(\)/);
  assert.doesNotMatch(imageProcessor, /new Response\(rawBody,/);
});

test('template changes update only the template field and preview selection is URL-only', () => {
  const start = templateService.indexOf('export async function updateRestaurant');
  const end = templateService.indexOf('export async function setRestaurantPublished', start);
  const update = templateService.slice(start, end);
  assert.match(update, /rejectUnknownKeys\(changes,[\s\S]*?template/);
  assert.match(update, /RESTAURANT_TEMPLATE_IDS\.has\(update\.template\)/);
  assert.match(update, /client\.from\('restaurants'\)\.update\(update\)/);
  assert.match(storefront, /const requestedPreviewTemplate = preview \? searchParams\.get\('template'\) : null/);
  assert.match(storefront, /const activeTemplate = allowedTemplates\.has\(requestedPreviewTemplate\)/);
  assert.doesNotMatch(storefront, /updateRestaurant\([^\n]*template/);
});

test('visitor cart is isolated in page memory and never written to shared browser storage', () => {
  assert.match(storefront, /const cart = new Map\(\)/);
  assert.match(storefront, /data-template="\$\{activeTemplate\}"/);
  assert.match(storefront, /function persistCheckout\(\) \{\}/);
  assert.doesNotMatch(storefront, /(?:localStorage|sessionStorage)\.(?:getItem|setItem|removeItem)/);
});
