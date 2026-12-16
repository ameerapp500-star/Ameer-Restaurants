import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('menu dashboard exposes category editing, item editing, and item creation controls', async () => {
  const source = await readFile(new URL('../src/lib/dashboard-ui.js', import.meta.url), 'utf8');
  assert.match(source, /id="dashCategoryForm"/);
  assert.match(source, /data-category-form=/);
  assert.match(source, /data-category-delete=/);
  assert.match(source, /id="dashItemForm"/);
  assert.match(source, /data-item-form=/);
  assert.match(source, /name="price"/);
  assert.match(source, /data-item-delete=/);
});

test('new menu items can upload an image after the item is saved', async () => {
  const source = await readFile(new URL('../src/lib/dashboard-ui.js', import.meta.url), 'utf8');
  const addForm = source.slice(source.indexOf('const menuView'), source.indexOf('const ordersView'));
  assert.match(addForm, /name="image_file" type="file"/);
  assert.match(source, /menuItemId:created\.id,file:imageFile/);
  assert.match(source, /تمت إضافة الوجبة، لكن تعذر رفع صورتها/);
});

test('existing menu items can replace their image through the authenticated image processor', async () => {
  const source = await readFile(new URL('../src/lib/dashboard-ui.js', import.meta.url), 'utf8');
  assert.match(source, /data-item-image=/);
  assert.match(source, /kind:'menu-item',menuItemId:input\.dataset\.itemImage,file/);
  assert.match(source, /تم تغيير صورة الوجبة وحفظها/);
});


test('new meal form offers suggested meal types directly in its category dropdown', async () => {
  const source = await readFile(new URL('../src/lib/dashboard-ui.js', import.meta.url), 'utf8');
  assert.match(source, /نوع الوجبة<select name="category_id"/);
  assert.match(source, /أكلات شرقية/);
  assert.match(source, /أكلات غربية/);
  assert.match(source, /مندي ومظبي/);
  assert.match(source, /مشويات/);
  assert.match(source, /قهوة وبارستا/);
  assert.match(source, /categoryId\.startsWith\('__new_category__:'/);
  assert.match(source, /saveMenuCategory\(client,activeRestaurant\.id,\{name:categoryName/);
  assert.doesNotMatch(source, /dashAddSuggestedCategories/);
});


test('category editor supports renaming, reordering, visibility and safe deletion with item reassignment', async () => {
  const source = await readFile(new URL('../src/lib/dashboard-ui.js', import.meta.url), 'utf8');
  assert.match(source, /data-category-form=/);
  assert.match(source, /حفظ تعديل القسم/);
  assert.match(source, /data-category-move=/);
  assert.match(source, /اختر القسم البديل/);
  assert.match(source, /data-category-delete=/);
  assert.match(source, /categoryItems\.filter|menu\.items\.filter\(item=>item\.category_id===categoryId\)/);
  assert.match(source, /await saveMenuItem\(client,activeRestaurant\.id,\{/);
  assert.match(source, /await deleteMenuCategory\(client,activeRestaurant\.id,categoryId\)/);
});


test('suggested meal types are available in add, edit, and reassignment controls, and category deletion is always separately visible', async () => {
  const source = await readFile(new URL('../src/lib/dashboard-ui.js', import.meta.url), 'utf8');
  assert.match(source, /const suggestedMealTypes = \[/);
  assert.match(source, /categoryOptions\(menu\.categories\)/);
  assert.match(source, /categoryOptions\(menu\.categories,'',category\.id\)/);
  assert.match(source, /categoryOptions\(menu\.categories,item\.category_id\)/);
  assert.match(source, /dash-category-delete-row/);
  assert.match(source, /categoryId\.startsWith\('__new_category__:'/);
});


test('category creation and renaming reject duplicate names using normalized Arabic text', async () => {
  const source = await readFile(new URL('../src/lib/dashboard-ui.js', import.meta.url), 'utf8');
  assert.match(source, /const categoryNameKey = name => String\(name \|\| ''\)\.normalize\('NFKC'\)/);
  assert.match(source, /const findDuplicateCategory = \(categories, name, excludeId = ''\)/);
  assert.match(source, /const duplicate=findDuplicateCategory\(menu\.categories,d\.name\)/);
  assert.match(source, /const duplicate=findDuplicateCategory\(menu\.categories,values\.name,form\.dataset\.categoryForm\)/);
  assert.match(source, /هذا القسم موجود مسبقاً باسم/);
  assert.match(source, /لا يمكن تغيير الاسم؛ يوجد قسم آخر باسم/);
});


test('menu categories render as clear responsive cards with item counts and visibility status', async () => {
  const source = await readFile(new URL('../src/lib/dashboard-ui.js', import.meta.url), 'utf8');
  const styles = await readFile(new URL('../src/lib/dashboard.css', import.meta.url), 'utf8');
  assert.match(source, /class="dash-category-card"/);
  assert.match(source, /dash-category-card-head/);
  assert.match(source, /وجبة/);
  assert.match(source, /ظاهر للزبائن/);
  assert.match(source, /مخفي/);
  assert.match(styles, /\.dash-menu-list section\.dash-category-card/);
  assert.match(styles, /\.dash-category-state\.is-visible/);
  assert.match(styles, /@media\(max-width:560px\)\{\.dash-menu-list section\.dash-category-card/);
});

test('owner profile exposes all eight selectable storefront templates', async () => {
  const source = await readFile(new URL('../src/lib/dashboard-ui.js', import.meta.url), 'utf8');
  const service = await readFile(new URL('../src/lib/restaurant-service.js', import.meta.url), 'utf8');
  const storefront = await readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');
  const styles = await readFile(new URL('../src/lib/storefront.css', import.meta.url), 'utf8');
  for (const id of ['signature','minimal','vibrant','modern','classic','luxury','rustic','fresh']) {
    assert.match(service, new RegExp(`id: '${id}'`));
    assert.match(styles, new RegExp(`data-template="${id}"`));
  }
  assert.match(source, /dash-template-picker/);
  assert.match(source, /name="template"/);
  assert.match(storefront, /data-template=/);
});


test('storefront template selector has responsive preview cards and visible selected state', async () => {
  const styles = await readFile(new URL('../src/lib/dashboard.css', import.meta.url), 'utf8');
  assert.match(styles, /\.dash-template-grid\{display:grid/);
  assert.match(styles, /\.dash-template-option:has\(input:checked\)/);
  assert.match(styles, /theme-preview-signature/);
  assert.match(styles, /theme-preview-luxury/);
  assert.match(styles, /@media\(max-width:760px\)\{\.dash-template-grid/);
});


test('template choice is saved immediately and provides a real preview link without publishing', async () => {
  const dashboard = await readFile(new URL('../src/lib/dashboard-ui.js', import.meta.url), 'utf8');
  const storefront = await readFile(new URL('../src/lib/storefront.js', import.meta.url), 'utf8');
  assert.match(dashboard, /اختر تصميم موقع مطعمك/);
  assert.match(dashboard, /id="dashTemplatePreview"/);
  assert.match(dashboard, /updateRestaurant\(client, activeRestaurant\.id, \{ template: selectedTemplate \}\)/);
  assert.match(dashboard, /preview=1&template=/);
  assert.match(storefront, /const requestedPreviewTemplate = preview \? searchParams\.get\('template'\) : null/);
  assert.match(storefront, /const activeTemplate = allowedTemplates\.has\(requestedPreviewTemplate\)/);
});

test('selected template styles override the default olive storefront skin', async () => {
  const styles = await readFile(new URL('../src/lib/storefront.css', import.meta.url), 'utf8');
  assert.match(styles, /\.restaurant-site\.theme-olive-menu\[data-template\]\{background:var\(--theme-bg\);color:var\(--theme-text\)\}/);
  assert.match(styles, /\.restaurant-site\.theme-olive-menu\[data-template\] \.store-cart-bar\{/);
  assert.match(styles, /\.restaurant-site\.theme-olive-menu\[data-template="luxury"\]/);
});


test('order alerts poll while owners and managers use other dashboard tabs and show a new-order badge', async () => {
  const source = await readFile(new URL('../src/lib/dashboard-ui.js', import.meta.url), 'utf8');
  const styles = await readFile(new URL('../src/lib/dashboard.css', import.meta.url), 'utf8');
  assert.match(source, /function startOrderAlerts\(\)/);
  assert.match(source, /window\.setInterval\(\(\) => refreshOrderAlerts\(restaurantId\), 15000\)/);
  assert.match(source, /data-order-alert-badge/);
  assert.match(source, /renderOrderAlertBadge\(\)/);
  assert.match(source, /وصل طلب جديد/);
  assert.match(styles, /\.dash-order-alert-badge/);
});
