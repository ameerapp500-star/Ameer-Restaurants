import { normalizeRestaurantSlug, validateRestaurantSlug } from './tenant.js';
import { removeRestaurantAsset } from './storage-service.js';


export const RESTAURANT_TEMPLATES = Object.freeze([
  { id: 'signature', name: 'الأمير الزيتوني', description: 'كريمي وزيتوني ولمسات ذهبية' },
  { id: 'minimal', name: 'البسيط الأنيق', description: 'أبيض ومساحات هادئة' },
  { id: 'vibrant', name: 'النابض بالحياة', description: 'ألوان دافئة وحيوية' },
  { id: 'modern', name: 'العصري', description: 'أزرق حديث وتفاصيل نظيفة' },
  { id: 'classic', name: 'الكلاسيكي', description: 'ألوان تراثية راقية' },
  { id: 'luxury', name: 'الفاخر', description: 'داكن وذهبي' },
  { id: 'rustic', name: 'الريفي', description: 'ألوان طبيعية وخشبية' },
  { id: 'fresh', name: 'المنعش', description: 'أخضر فاتح وإحساس طازج' }
]);
const RESTAURANT_TEMPLATE_IDS = new Set(RESTAURANT_TEMPLATES.map(template => template.id));

const DEFAULT_TEMPLATE = 'signature';
const CURRENCIES = new Set(['IQD', 'USD', 'SAR', 'AED', 'KWD', 'EUR']);
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function requireUuid(value, label) {
  if (typeof value !== 'string' || !UUID.test(value)) throw new Error(`${label}: المعرّف غير صالح.`);
  return value;
}

function requireClient(client) {
  if (!client?.from || !client?.auth) throw new Error('اتصال قاعدة البيانات غير مهيأ بعد.');
}
function requireRecord(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label}: يجب إرسال بيانات صحيحة.`);
  }
}
function rejectUnknownKeys(value, allowed, label) {
  const unknown = Object.keys(value).filter(key => !allowed.includes(key));
  if (unknown.length) throw new Error(`${label}: توجد حقول غير مسموحة: ${unknown.join(', ')}.`);
}
function requireText(value, label, min = 1, max = 100) {
  if (typeof value !== 'string') throw new Error(`${label}: يجب إدخال نص صحيح.`);
  const clean = value.trim();
  if (clean.length < min || clean.length > max) throw new Error(`${label}: الطول غير صحيح.`);
  return clean;
}

function optionalText(value, label, max) {
  if (value !== undefined && value !== null && typeof value !== 'string') {
    throw new Error(`${label}: يجب إدخال نص صحيح.`);
  }
  const clean = (value ?? '').trim();
  if (clean.length > max) throw new Error(`${label}: الحد الأقصى ${max} حرفاً.`);
  return clean || null;
}

function normalizePhone(value, label, minimumDigits, maximumDigits) {
  if (value !== undefined && value !== null && typeof value !== 'string') {
    throw new Error(`${label}: يجب إدخال رقم هاتف كنص.`);
  }
  const clean = (value ?? '').trim();
  if (!clean) return null;
  if (!/^[+0-9().\s-]+$/.test(clean)) throw new Error(`${label}: استخدم الأرقام وعلامات الهاتف فقط.`);
  const digits = clean.replace(/\D/g, '');
  if (digits.length < minimumDigits || digits.length > maximumDigits) {
    throw new Error(`${label}: عدد الأرقام غير صحيح.`);
  }
  return clean;
}

function normalizeImageUrl(value, label) {
  if (value !== undefined && value !== null && typeof value !== 'string') {
    throw new Error(`${label}: يجب إدخال رابط نصي.`);
  }
  const clean = (value ?? '').trim();
  if (!clean) return null;
  if (clean.length > 2048) throw new Error(`${label}: الرابط طويل أكثر من اللازم.`);
  let parsed;
  try { parsed = new URL(clean); } catch { throw new Error(`${label}: أدخل رابط صورة صحيحاً يبدأ بـ HTTPS.`); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new Error(`${label}: روابط الصور يجب أن تكون HTTPS عامة وآمنة.`);
  }
  return parsed.toString();
}
function unwrap({ data, error }) {
  if (error) throw new Error(error.message || 'تعذر إكمال العملية.');
  return data;
}
async function currentUser(client) {
  const { data, error } = await client.auth.getUser();
  if (error) throw new Error(error.message);
  if (!data?.user) throw new Error('سجّل الدخول أولاً.');
  return data.user;
}

export async function createRestaurant(client, input) {
  requireClient(client);
  requireRecord(input, 'بيانات المطعم');
  rejectUnknownKeys(input, ['name','slug','currency','brand_primary','brand_accent','locale','description','phone','whatsapp','address'], 'بيانات المطعم');
  const user = await currentUser(client);
  const name = requireText(input.name, 'اسم المطعم', 2, 100);
  if (input.slug !== undefined && input.slug !== null && typeof input.slug !== 'string') throw new Error('رابط المطعم يجب أن يكون نصاً صحيحاً.');
  const slugCheck = validateRestaurantSlug(input.slug?.trim() || name);
  if (!slugCheck.valid) throw new Error(slugCheck.reason);
  const template = DEFAULT_TEMPLATE;
  if (input.currency !== undefined && input.currency !== null && typeof input.currency !== 'string') throw new Error('العملة يجب أن تكون نصاً صحيحاً.');
  const currency = (input.currency || 'IQD').trim().toUpperCase();
  if (!CURRENCIES.has(currency)) throw new Error('العملة المختارة غير مدعومة حالياً.');
  for (const key of ['brand_primary', 'brand_accent']) {
    if (input[key] !== undefined && input[key] !== null && typeof input[key] !== 'string') throw new Error('لون الهوية يجب أن يكون نصاً صحيحاً.');
  }
  const brandPrimary = input.brand_primary ?? '#24211c';
  const brandAccent = input.brand_accent ?? '#c7a36b';
  if (!HEX_COLOR.test(brandPrimary) || !HEX_COLOR.test(brandAccent)) throw new Error('لون الهوية غير صالح.');
  if (input.locale !== undefined && !['ar', 'en'].includes(input.locale)) throw new Error('لغة المطعم غير مدعومة.');
  const result = unwrap(await client.rpc('create_restaurant_from_approved_application', {
    p_name: name,
    p_slug: slugCheck.slug,
    p_description: optionalText(input.description, 'وصف المطعم', 1000) || '',
    p_currency: currency,
    p_brand_primary: brandPrimary,
    p_brand_accent: brandAccent,
    p_locale: input.locale ?? 'ar',
    p_phone: normalizePhone(input.phone, 'رقم الهاتف', 5, 20),
    p_whatsapp: normalizePhone(input.whatsapp, 'رقم واتساب', 8, 15),
    p_address: optionalText(input.address, 'عنوان المطعم', 250)
  }));
  return result;

}

export async function getMyRestaurantApplication(client) {
  requireClient(client);
  const user = await currentUser(client);
  return unwrap(await client.from('restaurant_applications')
    .select('id,business_name,business_type,city,address,phone,evidence_url,proof_notes,status,review_note,reviewed_at,created_at')
    .eq('owner_user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle());
}

export async function submitRestaurantApplication(client, input) {
  requireClient(client);
  requireRecord(input, 'طلب إثبات المطعم');
  rejectUnknownKeys(input, ['business_name','business_type','city','address','phone','evidence_url','proof_notes'], 'طلب إثبات المطعم');
  await currentUser(client);
  const businessName = requireText(input.business_name, 'اسم المطعم', 2, 100);
  const businessType = requireText(input.business_type, 'نوع النشاط', 2, 80);
  const city = requireText(input.city, 'المدينة', 2, 100);
  const address = requireText(input.address, 'عنوان المطعم', 5, 250);
  const phone = normalizePhone(input.phone, 'رقم الهاتف', 5, 20);
  if (!phone) throw new Error('رقم هاتف المطعم مطلوب للتحقق.');
  const evidenceUrl = optionalText(input.evidence_url, 'رابط الإثبات', 2048);
  if (evidenceUrl) {
    let parsed;
    try { parsed = new URL(evidenceUrl); } catch { throw new Error('رابط الإثبات غير صالح.'); }
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error('رابط الإثبات يجب أن يكون HTTPS آمناً.');
  }
  const proofNotes = requireText(input.proof_notes, 'تفاصيل إثبات النشاط', 10, 1000);
  const { data, error } = await client.rpc('submit_restaurant_application', {
    p_business_name: businessName, p_business_type: businessType, p_city: city,
    p_address: address, p_phone: phone, p_evidence_url: evidenceUrl, p_proof_notes: proofNotes
  });
  if (error) throw new Error(error.message || 'تعذر إرسال طلب المراجعة.');
  return data;
}

export async function getMyRestaurantRole(client, restaurantId) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  const user = await currentUser(client);
  const result = await client.from('restaurant_members')
    .select('role')
    .eq('restaurant_id', restaurantId)
    .eq('user_id', user.id)
    .maybeSingle();
  return unwrap(result)?.role || null;
}

export async function listMyRestaurants(client) {
  requireClient(client);
  await currentUser(client);
  return unwrap(await client.from('restaurants').select('*').order('created_at', { ascending: false }));
}

export async function updateRestaurant(client, restaurantId, changes) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  requireRecord(changes, 'تعديلات المطعم');
  rejectUnknownKeys(changes, ['name','description','logo_url','cover_url','brand_primary','brand_accent','currency','locale','phone','whatsapp','address','template'], 'تعديلات المطعم');
  await currentUser(client);
  const allowed = ['name','description','logo_url','cover_url','brand_primary','brand_accent','currency','locale','phone','whatsapp','address','template'];
  const update = {};
  for (const key of allowed) if (Object.hasOwn(changes, key)) update[key] = changes[key];
  for (const key of ['logo_url','cover_url']) if (Object.hasOwn(update,key)) update[key] = normalizeImageUrl(update[key], key === 'logo_url' ? 'رابط الشعار' : 'رابط الغلاف');
  if (Object.hasOwn(update, 'name')) update.name = requireText(update.name, 'اسم المطعم', 2, 100);
  if (Object.hasOwn(update, 'description')) update.description = optionalText(update.description, 'وصف المطعم', 1000) || '';
  if (Object.hasOwn(update, 'phone')) update.phone = normalizePhone(update.phone, 'رقم الهاتف', 5, 20);
  if (Object.hasOwn(update, 'whatsapp')) update.whatsapp = normalizePhone(update.whatsapp, 'رقم واتساب', 8, 15);
  if (Object.hasOwn(update, 'address')) update.address = optionalText(update.address, 'عنوان المطعم', 250);

  if (Object.hasOwn(update, 'currency')) {
    if (typeof update.currency !== 'string') throw new Error('العملة يجب أن تكون نصاً صحيحاً.');
    update.currency = update.currency.trim().toUpperCase();
    if (!CURRENCIES.has(update.currency)) throw new Error('العملة المختارة غير مدعومة.');
    const existing = await client.from('menu_items').select('id', { count: 'exact', head: true }).eq('restaurant_id', restaurantId);
    if (existing.error) throw new Error(existing.error.message);
    if (existing.count) throw new Error('لا يمكن تغيير عملة المطعم بعد إضافة الوجبات حتى لا تتغير قيمة الأسعار.');
  }
  if (Object.hasOwn(update, 'template')) {
    if (typeof update.template !== 'string' || !RESTAURANT_TEMPLATE_IDS.has(update.template)) {
      throw new Error('قالب الموقع المختار غير مدعوم.');
    }
  }
  if (Object.hasOwn(update, 'locale')) {
    if (!['ar', 'en'].includes(update.locale)) throw new Error('لغة المطعم غير مدعومة.');
  }
  for (const key of ['brand_primary','brand_accent']) {
    if (Object.hasOwn(update, key) &&
        (typeof update[key] !== 'string' || !HEX_COLOR.test(update[key]))) {
      throw new Error('لون الهوية غير صالح.');
    }
  }
  if (!Object.keys(update).length) throw new Error('ماكو تغييرات صالحة للحفظ.');
  return unwrap(await client.from('restaurants').update(update).eq('id', restaurantId).select('*').single());
}

export async function setRestaurantPublished(client, restaurantId, published) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  if (typeof published !== 'boolean') throw new Error('حالة نشر المطعم يجب أن تكون true أو false.');
  await currentUser(client);
  if (published) {
    const categoryResult = await client.from('menu_categories').select('id').eq('restaurant_id', restaurantId).eq('is_visible', true);
    if (categoryResult.error) throw new Error(categoryResult.error.message);
    const visibleCategoryIds = (categoryResult.data || []).map(row => row.id);
    if (!visibleCategoryIds.length) throw new Error('أضف قسماً ظاهراً ووجبة متاحة واحدة على الأقل قبل نشر الموقع.');
    const itemResult = await client.from('menu_items').select('id', { count: 'exact', head: true }).eq('restaurant_id', restaurantId).eq('status', 'available').in('category_id', visibleCategoryIds);
    if (itemResult.error) throw new Error(itemResult.error.message);
    if (!itemResult.count) throw new Error('أضف وجبة متاحة ضمن قسم ظاهر قبل نشر الموقع.');
  }
  return unwrap(await client.from('restaurants').update({ status: published ? 'published' : 'draft' }).eq('id', restaurantId).select('*').single());
}

export async function getRestaurantDomain(client, restaurantId) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  await currentUser(client);
  return unwrap(await client.from('restaurant_domains')
    .select('id,restaurant_id,hostname,status,verification_token,verified_at,created_at')
    .eq('restaurant_id', restaurantId).maybeSingle());
}

export async function registerRestaurantDomain(client, restaurantId, hostname) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  await currentUser(client);
  if (typeof hostname !== 'string') throw new Error('اسم النطاق يجب أن يكون نصاً صحيحاً.');
  const clean = hostname.trim().toLowerCase();
  if (clean.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(clean)) {
    throw new Error('اكتب الدومين فقط، بدون https أو مسار أو منفذ.');
  }
  const rows = unwrap(await client.rpc('register_my_restaurant_domain', {
    p_restaurant_id: restaurantId, p_hostname: clean
  }));
  return Array.isArray(rows) ? rows[0] : rows;
}

export async function verifyRestaurantDomain(client, restaurantId) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  const { data, error } = await client.functions.invoke('restaurant-domains', {
    method: 'POST', body: { restaurant_id: restaurantId }
  });
  if (error) {
    let message = error.message || 'تعذر التحقق من الدومين.';
    try { const body = await error.context?.json?.(); if (body?.error) message = body.error; } catch {}
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function listMenu(client, restaurantId) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  await currentUser(client);
  const [categories, items] = await Promise.all([
    client.from('menu_categories').select('*').eq('restaurant_id', restaurantId).order('sort_order'),
    client.from('menu_items').select('*').eq('restaurant_id', restaurantId).order('sort_order')
  ]);
  return { categories: unwrap(categories), items: unwrap(items) };
}

export async function saveMenuCategory(client, restaurantId, category) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  requireRecord(category, 'بيانات القسم');
  rejectUnknownKeys(category, ['id','name','description','sort_order','is_visible'], 'بيانات القسم');
  await currentUser(client);
  if (category.id !== undefined) requireUuid(category.id, 'معرّف القسم');
  if (category.description !== undefined && category.description !== null && typeof category.description !== 'string') throw new Error('وصف القسم يجب أن يكون نصاً صحيحاً.');
  if (category.sort_order !== undefined && (!Number.isSafeInteger(category.sort_order) || category.sort_order < 0)) throw new Error('ترتيب القسم غير صالح.');
  if (category.is_visible !== undefined && typeof category.is_visible !== 'boolean') throw new Error('حالة ظهور القسم يجب أن تكون منطقية.');
  const payload = {
    restaurant_id: restaurantId,
    name: requireText(category.name, 'اسم القسم', 1, 80),
    description: (category.description ?? '').trim().slice(0, 500),
    sort_order: category.sort_order ?? 0,
    is_visible: category.is_visible ?? true
  };
  const query = category.id
    ? client.from('menu_categories').update(payload).eq('id', category.id).eq('restaurant_id', restaurantId)
    : client.from('menu_categories').insert(payload);
  return unwrap(await query.select('*').single());
}

export async function saveMenuItem(client, restaurantId, item) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  requireRecord(item, 'بيانات الوجبة');
  rejectUnknownKeys(item, ['id','category_id','name','description','image_url','price_minor','currency','status','sort_order'], 'بيانات الوجبة');
  await currentUser(client);
  if (item.id !== undefined) requireUuid(item.id, 'معرّف الوجبة');
  if (typeof item.price_minor !== 'number') throw new Error('السعر يجب أن يُرسل كرقم وليس كنص.');
  const price = item.price_minor;
  if (!Number.isSafeInteger(price) || price < 0) throw new Error('السعر يجب أن يكون رقماً صحيحاً غير سالب.');
  const categoryId = requireUuid(item.category_id, 'معرّف القسم');
  const restaurant = unwrap(await client.from('restaurants').select('currency').eq('id', restaurantId).single());
  if (item.currency !== undefined && item.currency !== null && typeof item.currency !== 'string') {
    throw new Error('عملة الوجبة يجب أن تكون نصاً صحيحاً.');
  }
  const selectedCurrency = (item.currency || restaurant.currency).toUpperCase();
  if (selectedCurrency !== restaurant.currency) throw new Error('عملة الوجبة يجب أن تطابق عملة المطعم.');
  if (item.status !== undefined && !['available','sold_out','coming_soon','hidden'].includes(item.status)) throw new Error('حالة الوجبة غير صالحة.');
  if (item.sort_order !== undefined && (!Number.isSafeInteger(item.sort_order) || item.sort_order < 0)) throw new Error('ترتيب الوجبة غير صالح.');
  const payload = {
    restaurant_id: restaurantId,
    category_id: categoryId,
    name: requireText(item.name, 'اسم الوجبة', 1, 100),
    description: optionalText(item.description, 'وصف الوجبة', 1000) || '',
    price_minor: price,
    currency: selectedCurrency,
    status: item.status ?? 'available',
    sort_order: item.sort_order ?? 0
  };
  // On edits, an omitted image_url means "leave the current image unchanged".
  // An explicit null/empty value still lets the owner remove the image.
  if (!item.id || Object.hasOwn(item, 'image_url')) {
    payload.image_url = normalizeImageUrl(item.image_url, 'رابط صورة الوجبة');
  }
  if (!CURRENCIES.has(payload.currency)) throw new Error('العملة المختارة غير مدعومة.');
  const query = item.id
    ? client.from('menu_items').update(payload).eq('id', item.id).eq('restaurant_id', restaurantId)
    : client.from('menu_items').insert(payload);
  return unwrap(await query.select('*').single());
}

export async function deleteMenuCategory(client, restaurantId, categoryId) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  requireUuid(categoryId, 'معرّف القسم');
  await currentUser(client);
  const { data, error } = await client.rpc('delete_empty_menu_category', {
    p_restaurant_id: restaurantId,
    p_category_id: categoryId
  });
  if (error) throw new Error(error.message || 'تعذر حذف القسم.');
  if (data !== true) throw new Error('لم يتم تأكيد حذف القسم.');
  return true;
}

export async function deleteMenuItem(client, restaurantId, itemId) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  requireUuid(itemId, 'معرّف الوجبة');
  await currentUser(client);
  // Remove the owned image first. If Storage refuses deletion, the helper
  // restores image_path so the owner can retry instead of orphaning the file.
  await removeRestaurantAsset(client, {
    restaurantId,
    kind: 'menu-item',
    menuItemId: itemId
  });
  return unwrap(await client.from('menu_items')
    .delete()
    .eq('restaurant_id', restaurantId)
    .eq('id', itemId)
    .select('id')
    .single());
}

export async function getPublicStorefront(client, slug, { preview = false, offset = 0, limit = 24 } = {}) {
  if (!client?.functions?.invoke) throw new Error('اتصال خدمات الموقع غير مهيأ بعد.');
  const normalized = normalizeRestaurantSlug(slug);
  if (!normalized || normalized !== slug) throw new Error('رابط المطعم غير صالح.');
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 50000) throw new Error('موضع تحميل القائمة غير صالح.');
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 48) throw new Error('حجم دفعة القائمة غير صالح.');
  const { data, error } = await client.functions.invoke('public-storefront', { body: { slug: normalized, offset, limit, ...(preview ? { preview: true } : {}) } });
  if (error) throw new Error(error.message || 'تعذر تحميل موقع المطعم.');
  if (!data?.restaurant) return null;
  return { restaurant: data.restaurant, categories: data.categories || [], items: data.items || [], pagination: data.pagination || { offset, limit, has_more: false, next_offset: null } };
}

const ORDER_STATUSES = new Set(['new','confirmed','preparing','ready','completed','cancelled']);
export function isValidOrderStatusTransition(previousStatus, nextStatus) {
  // Statuses may be corrected in either direction by an authorized restaurant manager.
  return ORDER_STATUSES.has(previousStatus) &&
    ORDER_STATUSES.has(nextStatus) &&
    previousStatus !== nextStatus;
}

export async function listRestaurantStaff(client, restaurantId) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  await currentUser(client);
  return unwrap(await client.rpc('list_my_restaurant_staff', { p_restaurant_id: restaurantId }));
}

export async function updateRestaurantStaffRole(client, restaurantId, userId, role) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  requireUuid(userId, 'معرّف الموظف');
  if (!['manager', 'editor'].includes(role)) throw new Error('دور الموظف غير صالح.');
  await currentUser(client);
  const rows = unwrap(await client.rpc('update_restaurant_staff_role', {
    p_restaurant_id: restaurantId, p_user_id: userId, p_role: role
  }));
  const result = Array.isArray(rows) ? rows[0] : rows;
  if (!result || result.user_id !== userId || result.role !== role) {
    throw new Error('لم يتم تأكيد تحديث صلاحية الموظف.');
  }
  return result;
}

export async function removeRestaurantStaff(client, restaurantId, userId) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  requireUuid(userId, 'معرّف الموظف');
  await currentUser(client);
  const removedUserId = unwrap(await client.rpc('remove_restaurant_staff_member', {
    p_restaurant_id: restaurantId, p_user_id: userId
  }));
  if (removedUserId !== userId) throw new Error('لم يتم تأكيد إزالة الموظف.');
  return { user_id: removedUserId };
}

export async function createRestaurantStaffInvitation(client, restaurantId, email, role) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  if (typeof email !== 'string') throw new Error('البريد الإلكتروني يجب أن يكون نصاً صحيحاً.');
  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new Error('أدخل بريداً إلكترونياً صحيحاً.');
  if (!['manager', 'editor'].includes(role)) throw new Error('دور الدعوة غير صالح.');
  await currentUser(client);
  const rows = unwrap(await client.rpc('create_restaurant_staff_invitation', {
    p_restaurant_id: restaurantId, p_email: cleanEmail, p_role: role
  }));
  const invitation = Array.isArray(rows) ? rows[0] : rows;
  if (!invitation || !UUID.test(invitation.invitation_id || '') ||
      !/^[0-9a-f]{64}$/i.test(invitation.invite_token || '') ||
      invitation.invited_email !== cleanEmail || invitation.invited_role !== role ||
      !Number.isFinite(Date.parse(invitation.expires_at))) {
    throw new Error('لم يتم تأكيد إنشاء دعوة الموظف بشكل صحيح.');
  }
  return invitation;
}

export async function listRestaurantStaffInvitations(client, restaurantId) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  await currentUser(client);
  return unwrap(await client.rpc('list_restaurant_staff_invitations', { p_restaurant_id: restaurantId }));
}

export async function revokeRestaurantStaffInvitation(client, restaurantId, invitationId) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  requireUuid(invitationId, 'معرّف الدعوة');
  await currentUser(client);
  const revoked = unwrap(await client.rpc('revoke_restaurant_staff_invitation', {
    p_restaurant_id: restaurantId, p_invitation_id: invitationId
  }));
  if (revoked !== true) throw new Error('الدعوة غير موجودة أو سبق قبولها أو إلغاؤها.');
  return true;
}

export async function acceptRestaurantStaffInvitation(client, token) {
  requireClient(client);
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/i.test(token)) {
    throw new Error('رابط دعوة الموظف غير صالح.');
  }
  await currentUser(client);
  const rows = unwrap(await client.rpc('accept_restaurant_staff_invitation', { p_invite_token: token }));
  const result = Array.isArray(rows) ? rows[0] : rows;
  if (!result || !UUID.test(result.restaurant_id || '') || !['manager', 'editor'].includes(result.role)) {
    throw new Error('لم يتم تأكيد قبول دعوة الموظف.');
  }
  return result;
}

export async function listRestaurantOrders(client, restaurantId) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  await currentUser(client);
  return unwrap(await client.from('orders').select('*, order_items(*)').eq('restaurant_id', restaurantId).order('created_at', { ascending: false }).limit(100));
}

export async function editRestaurantOrderItems(client, restaurantId, orderId, items) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  requireUuid(orderId, 'معرّف الطلب');
  await currentUser(client);
  if (!Array.isArray(items) || items.length < 1 || items.length > 50) {
    throw new Error('يجب أن يحتوي الطلب على صنف واحد على الأقل.');
  }
  const { data, error } = await client.rpc('owner_edit_restaurant_order', {
    p_restaurant_id: restaurantId,
    p_order_id: orderId,
    p_items: items
  });
  if (error) throw new Error(error.message || 'تعذر تعديل الطلب.');
  if (!data?.order || data.order.id !== orderId || data.order.restaurant_id !== restaurantId ||
      !Array.isArray(data.order_items)) {
    throw new Error('لم يصل تأكيد صحيح لحفظ تعديل الطلب. حدّث القائمة للتحقق.');
  }
  return { ...data.order, order_items: data.order_items };
}

export async function deleteRestaurantOrder(client, restaurantId, orderId) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  requireUuid(orderId, 'معرّف الطلب');
  await currentUser(client);
  const result = await client.from('orders').delete()
    .eq('restaurant_id', restaurantId)
    .eq('id', orderId)
    .select('id, restaurant_id')
    .maybeSingle();
  if (result.error) throw new Error(result.error.message || 'تعذر حذف الطلب.');
  if (!result.data || result.data.id !== orderId || result.data.restaurant_id !== restaurantId) {
    throw new Error('لم يتم تأكيد حذف الطلب. حدّث قائمة الطلبات للتحقق.');
  }
  return result.data;
}

export async function updateRestaurantOrderStatus(client, restaurantId, orderId, status, previousStatus) {
  requireClient(client);
  requireUuid(restaurantId, 'معرّف المطعم');
  requireUuid(orderId, 'معرّف الطلب');
  await currentUser(client);
  if (!isValidOrderStatusTransition(previousStatus, status)) {
    throw new Error('انتقال حالة الطلب غير مسموح. حدّث الطلب أولاً ثم جرّب مرة ثانية.');
  }
  const result = await client.from('orders').update({ status })
    .eq('restaurant_id', restaurantId)
    .eq('id', orderId)
    .eq('status', previousStatus)
    .select('*')
    .maybeSingle();
  if (result.error) throw new Error(result.error.message || 'تعذر تحديث حالة الطلب.');
  if (!result.data) throw new Error('حالة الطلب تغيّرت من مستخدم آخر. حدّث قائمة الطلبات ثم جرّب مرة ثانية.');
  if (result.data.id !== orderId || result.data.status !== status ||
      (result.data.restaurant_id != null && result.data.restaurant_id !== restaurantId)) {
    throw new Error('لم يتم استلام تأكيد مطابق لتحديث حالة الطلب. حدّث القائمة للتحقق من الحالة الحالية.');
  }
  return result.data;
}
