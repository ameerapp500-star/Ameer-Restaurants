const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validateAssetTarget({ restaurantId, kind, menuItemId = null }) {
  if (!UUID.test(String(restaurantId || ''))) throw new Error('معرّف المطعم غير صالح.');
  if (!['logo', 'cover', 'menu-item'].includes(kind)) throw new Error('نوع الصورة غير صالح.');
  if (kind === 'menu-item') {
    if (!UUID.test(String(menuItemId || ''))) throw new Error('احفظ الوجبة أولاً ثم ارفع صورتها.');
  } else if (menuItemId != null) {
    throw new Error('لا يمكن ربط صورة الشعار أو الغلاف بوجبة.');
  }
}

function isOwnedAssetPath(path, restaurantId, kind, menuItemId = null) {
  if (typeof path !== 'string' || !path.endsWith('.webp')) return false;
  const filename = path.slice(path.lastIndexOf('/') + 1, -5);
  if (!UUID.test(filename)) return false;
  if (kind === 'logo') return path.startsWith(`${restaurantId}/logo/`) && path.split('/').length === 3;
  if (kind === 'cover') return path.startsWith(`${restaurantId}/cover/`) && path.split('/').length === 3;
  return kind === 'menu-item' && UUID.test(String(menuItemId || '')) &&
    path.startsWith(`${restaurantId}/items/${menuItemId}/`) && path.split('/').length === 4;
}

async function validateImage(file) {
  if (!file || !IMAGE_TYPES.has(file.type)) throw new Error('اختر صورة JPG أو PNG أو WebP فقط.');
  if (file.size < 1 || file.size > MAX_IMAGE_BYTES) throw new Error('حجم الصورة يجب ألا يتجاوز 5 ميغابايت.');
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const isJpeg = file.type === 'image/jpeg' && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng = file.type === 'image/png' &&
    bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 &&
    bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d &&
    bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  const isWebp = file.type === 'image/webp' &&
    bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
  if (!isJpeg && !isPng && !isWebp) throw new Error('محتوى الملف لا يطابق نوع الصورة المحدد.');
}

async function prepareImageForUpload(file) {
  if (typeof createImageBitmap !== 'function') return file;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / bitmap.width, 1600 / bitmap.height);
    if (scale === 1 && file.type === 'image/webp') return file;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: true });
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.82));
    if (!blob || blob.type !== 'image/webp') return file;
    return new File([blob], 'restaurant-image.webp', { type: 'image/webp', lastModified: Date.now() });
  } catch {
    return file;
  } finally {
    bitmap?.close?.();
  }
}

function isExpectedUploadedPath(path, restaurantId, kind, menuItemId = null) {
  if (typeof path !== 'string') return false;
  const file = '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.webp';
  const folder = kind === 'logo' ? 'logo' : kind === 'cover' ? 'cover' : `items/${menuItemId}`;
  return new RegExp('^' + restaurantId + '/' + folder + '/' + file + '$', 'i').test(path);
}

export async function uploadRestaurantAsset(client, { restaurantId, kind, file, menuItemId = null }) {
  if (!client?.functions?.invoke) throw new Error('خدمة معالجة الصور غير مهيأة بعد.');
  validateAssetTarget({ restaurantId, kind, menuItemId });
  await validateImage(file);
  const preparedFile = await prepareImageForUpload(file);
  if (preparedFile.size > MAX_IMAGE_BYTES) throw new Error('الصورة بعد تجهيزها أكبر من 5 ميغابايت.');

  const form = new FormData();
  form.append('restaurant_id', restaurantId);
  form.append('kind', kind);
  if (menuItemId) form.append('menu_item_id', menuItemId);
  form.append('file', preparedFile, preparedFile.name || 'restaurant-image.webp');

  const { data, error } = await client.functions.invoke('process-restaurant-image', { body: form });
  if (error) throw new Error(error.message || 'تعذرت معالجة الصورة على الخادم.');
  if (data?.content_type !== 'image/webp' ||
      !isExpectedUploadedPath(data?.path, restaurantId, kind, menuItemId)) {
    throw new Error('مسار الصورة المعالجة لا يطابق المطعم أو نوع الصورة المطلوب.');
  }
  return data.path;
}

export async function removeRestaurantAsset(client, { restaurantId, kind, menuItemId = null }) {
  if (!client?.storage || !client?.from) throw new Error('اتصال التخزين غير مهيأ بعد.');
  validateAssetTarget({ restaurantId, kind, menuItemId });
  const table = kind === 'menu-item' ? 'menu_items' : 'restaurants';
  const id = kind === 'menu-item' ? menuItemId : restaurantId;
  const column = kind === 'logo' ? 'logo_path' : kind === 'cover' ? 'cover_path' : 'image_path';
  let readQuery = client.from(table).select(column).eq('id', id);
  if (table === 'menu_items') readQuery = readQuery.eq('restaurant_id', restaurantId);
  const { data, error } = await readQuery.maybeSingle();
  if (error) throw new Error(error.message);
  if (!data?.[column]) return;
  if (!isOwnedAssetPath(data[column], restaurantId, kind, menuItemId)) {
    throw new Error('مسار الصورة لا يطابق المطعم أو السجل المحدد؛ لم يتم حذف أي ملف.');
  }
  // Compare-and-swap: never clear a newer image uploaded after the read above.
  let updateQuery = client.from(table).update({ [column]: null }).eq('id', id).eq(column, data[column]);
  if (table === 'menu_items') updateQuery = updateQuery.eq('restaurant_id', restaurantId);
  const { data: updated, error: updateError } = await updateQuery.select('id').maybeSingle();
  if (updateError || !updated) throw new Error(updateError?.message || 'تغيرت الصورة أثناء الحذف؛ حدّث الصفحة وحاول مرة ثانية.');
  const { error: removeError } = await client.storage.from('restaurant-assets').remove([data[column]]);
  if (removeError) {
    // Restore the pointer when Storage deletion fails so the object remains
    // discoverable and a later retry can clean it up safely.
    let restoreQuery = client.from(table).update({ [column]: data[column] }).eq('id', id).is(column, null);
    if (table === 'menu_items') restoreQuery = restoreQuery.eq('restaurant_id', restaurantId);
    const { error: restoreError } = await restoreQuery.select('id').maybeSingle();
    if (restoreError) throw new Error(`${removeError.message}; تعذرت استعادة رابط الصورة: ${restoreError.message}`);
    throw new Error(removeError.message);
  }
}
, 'i').test(path);
}

export async function uploadRestaurantAsset(client, { restaurantId, kind, file, menuItemId = null }) {
  if (!client?.functions?.invoke) throw new Error('خدمة معالجة الصور غير مهيأة بعد.');
  validateAssetTarget({ restaurantId, kind, menuItemId });
  await validateImage(file);
  const preparedFile = await prepareImageForUpload(file);
  if (preparedFile.size > MAX_IMAGE_BYTES) throw new Error('الصورة بعد تجهيزها أكبر من 5 ميغابايت.');

  const form = new FormData();
  form.append('restaurant_id', restaurantId);
  form.append('kind', kind);
  if (menuItemId) form.append('menu_item_id', menuItemId);
  form.append('file', preparedFile, preparedFile.name || 'restaurant-image.webp');

  const { data, error } = await client.functions.invoke('process-restaurant-image', { body: form });
  if (error) throw new Error(error.message || 'تعذرت معالجة الصورة على الخادم.');
  if (!data?.path || data.content_type !== 'image/webp') {
    throw new Error('لم يرجع الخادم مسار الصورة المعالجة بشكل صحيح.');
  }
  return data.path;
}

export async function removeRestaurantAsset(client, { restaurantId, kind, menuItemId = null }) {
  if (!client?.storage || !client?.from) throw new Error('اتصال التخزين غير مهيأ بعد.');
  validateAssetTarget({ restaurantId, kind, menuItemId });
  const table = kind === 'menu-item' ? 'menu_items' : 'restaurants';
  const id = kind === 'menu-item' ? menuItemId : restaurantId;
  const column = kind === 'logo' ? 'logo_path' : kind === 'cover' ? 'cover_path' : 'image_path';
  let readQuery = client.from(table).select(column).eq('id', id);
  if (table === 'menu_items') readQuery = readQuery.eq('restaurant_id', restaurantId);
  const { data, error } = await readQuery.maybeSingle();
  if (error) throw new Error(error.message);
  if (!data?.[column]) return;
  if (!isOwnedAssetPath(data[column], restaurantId, kind, menuItemId)) {
    throw new Error('مسار الصورة لا يطابق المطعم أو السجل المحدد؛ لم يتم حذف أي ملف.');
  }
  // Compare-and-swap: never clear a newer image uploaded after the read above.
  let updateQuery = client.from(table).update({ [column]: null }).eq('id', id).eq(column, data[column]);
  if (table === 'menu_items') updateQuery = updateQuery.eq('restaurant_id', restaurantId);
  const { data: updated, error: updateError } = await updateQuery.select('id').maybeSingle();
  if (updateError || !updated) throw new Error(updateError?.message || 'تغيرت الصورة أثناء الحذف؛ حدّث الصفحة وحاول مرة ثانية.');
  const { error: removeError } = await client.storage.from('restaurant-assets').remove([data[column]]);
  if (removeError) {
    // Restore the pointer when Storage deletion fails so the object remains
    // discoverable and a later retry can clean it up safely.
    let restoreQuery = client.from(table).update({ [column]: data[column] }).eq('id', id).is(column, null);
    if (table === 'menu_items') restoreQuery = restoreQuery.eq('restaurant_id', restaurantId);
    const { error: restoreError } = await restoreQuery.select('id').maybeSingle();
    if (restoreError) throw new Error(`${removeError.message}; تعذرت استعادة رابط الصورة: ${restoreError.message}`);
    throw new Error(removeError.message);
  }
}
