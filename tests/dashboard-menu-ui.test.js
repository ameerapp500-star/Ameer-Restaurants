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


test('restaurant managers can add the suggested menu categories in one action', async () => {
  const source = await readFile(new URL('../src/lib/dashboard-ui.js', import.meta.url), 'utf8');
  assert.match(source, /id="dashAddSuggestedCategories"/);
  assert.match(source, /const SUGGESTED_MENU_CATEGORIES = \['أكلات شرقية','أكلات غربية','مندي ومظبي','مشويات'/);
  assert.match(source, /missingNames = SUGGESTED_MENU_CATEGORIES\.filter/);
  assert.match(source, /saveMenuCategory\(client, activeRestaurant\.id/);
  assert.match(source, /كل التصنيفات الجاهزة موجودة بالفعل/);
  assert.match(source, /هسه تگدر تختار الصنف من قائمة إضافة الوجبة/);
});
