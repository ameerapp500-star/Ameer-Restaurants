const BUCKET = 'restaurant-assets';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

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
function extensionFor(type) {
  return ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' })[type];
}
function storageError(error) {
  if (error) throw new Error(error.message || 'تعذر رفع الصورة.');
}

export async function uploadRestaurantAsset(client, { restaurantId, kind, file, menuItemId = null }) {
  if (!client?.storage || !client?.from) throw new Error('اتصال التخزين غير مهيأ بعد.');
  if (!/^[0-9a-f-]{36}$/i.test(String(restaurantId || ''))) throw new Error('معرّف المطعم غير صالح.');
  if (!['logo', 'cover', 'menu-item'].includes(kind)) throw new Error('نوع الصورة غير صالح.');
  if (kind === 'menu-item' && !/^[0-9a-f-]{36}$/i.test(String(menuItemId || ''))) throw new Error('احفظ الوجبة أولاً ثم ارفع صورتها.');
  await validateImage(file);

  const folder = kind === 'logo' ? 'logo' : kind === 'cover' ? 'cover' : `items/${menuItemId}`;
  const path = `${restaurantId}/${folder}/${crypto.randomUUID()}.${extensionFor(file.type)}`;
  const { data: uploaded, error: uploadError } = await client.storage.from(BUCKET).upload(path, file, {
    contentType: file.type,
    cacheControl: '3600',
    upsert: false
  });
  storageError(uploadError);

  const table = kind === 'menu-item' ? 'menu_items' : 'restaurants';
  const id = kind === 'menu-item' ? menuItemId : restaurantId;
  const column = kind === 'logo' ? 'logo_path' : kind === 'cover' ? 'cover_path' : 'image_path';
  let readQuery = client.from(table).select(column).eq('id', id);
  if (table === 'menu_items') readQuery = readQuery.eq('restaurant_id', restaurantId);
  const { data: previous, error: readError } = await readQuery.maybeSingle();
  if (readError || !previous) {
    await client.storage.from(BUCKET).remove([uploaded.path]);
    throw new Error(readError?.message || 'تعذر التحقق من سجل الصورة.');
  }
  let updateQuery = client.from(table).update({ [column]: uploaded.path }).eq('id', id);
  if (table === 'menu_items') updateQuery = updateQuery.eq('restaurant_id', restaurantId);
  const { data: updated, error: updateError } = await updateQuery.select('id').maybeSingle();
  if (updateError || !updated) {
    await client.storage.from(BUCKET).remove([uploaded.path]);
    throw new Error(updateError?.message || 'ليست لديك صلاحية تحديث صورة هذا السجل.');
  }
  if (previous[column]) await client.storage.from(BUCKET).remove([previous[column]]);
  return uploaded.path;
}

export async function removeRestaurantAsset(client, { restaurantId, kind, menuItemId = null }) {
  if (!client?.storage || !client?.from) throw new Error('اتصال التخزين غير مهيأ بعد.');
  const table = kind === 'menu-item' ? 'menu_items' : 'restaurants';
  const id = kind === 'menu-item' ? menuItemId : restaurantId;
  const column = kind === 'logo' ? 'logo_path' : kind === 'cover' ? 'cover_path' : kind === 'menu-item' ? 'image_path' : null;
  if (!column || !id) throw new Error('بيانات الصورة غير صالحة.');
  let readQuery = client.from(table).select(column).eq('id', id);
  if (table === 'menu_items') readQuery = readQuery.eq('restaurant_id', restaurantId);
  const { data, error } = await readQuery.maybeSingle();
  if (error) throw new Error(error.message);
  if (!data?.[column]) return;
  let updateQuery = client.from(table).update({ [column]: null }).eq('id', id);
  if (table === 'menu_items') updateQuery = updateQuery.eq('restaurant_id', restaurantId);
  const { data: updated, error: updateError } = await updateQuery.select('id').maybeSingle();
  if (updateError || !updated) throw new Error(updateError?.message || 'ليست لديك صلاحية حذف صورة هذا السجل.');
  const { error: removeError } = await client.storage.from(BUCKET).remove([data[column]]);
  if (removeError) throw new Error(removeError.message);
}
