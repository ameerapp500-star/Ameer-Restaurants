const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function submitGuestOrder(client, {
  restaurantSlug,
  customerName,
  customerPhone,
  customer_name,
  customer_phone,
  deliveryAddress,
  delivery_address,
  notes = '',
  items,
  idempotencyKey,
  preview = false
}) {
  if (!client?.functions?.invoke) throw new Error('خدمة الطلبات غير مهيأة.');
  const rawName = customerName ?? customer_name;
  const rawPhone = customerPhone ?? customer_phone;
  const rawAddress = deliveryAddress ?? delivery_address ?? '';
  if (typeof restaurantSlug !== 'string' || typeof rawName !== 'string' ||
      typeof rawPhone !== 'string' || typeof rawAddress !== 'string' ||
      typeof notes !== 'string' || typeof idempotencyKey !== 'string' || typeof preview !== 'boolean') {
    throw new Error('بيانات الطلب يجب أن تكون نصوصاً صحيحة.');
  }
  const slug = restaurantSlug.trim().toLowerCase();
  const name = rawName.trim();
  const phone = rawPhone.trim();
  const address = rawAddress.trim();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error('رابط المطعم غير صالح.');
  const requestKey = idempotencyKey.trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestKey)) throw new Error('معرّف الطلب غير صالح.');
  if (name.length < 2 || name.length > 100) throw new Error('اكتب اسماً صحيحاً.');
  if (!/^[+0-9().\s-]+$/.test(phone) || phone.replace(/\D/g, '').length < 5 || phone.replace(/\D/g, '').length > 20) {
    throw new Error('اكتب رقم هاتف صحيحاً من 5 إلى 20 رقماً.');
  }
  if (!Array.isArray(items) || items.length < 1 || items.length > 50) throw new Error('سلة الطلب غير صالحة.');
  const normalizedItems = items.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { menu_item_id: '', quantity: Number.NaN };
    }
    if (typeof item.menu_item_id !== 'string' || typeof item.quantity !== 'number') {
      return { menu_item_id: '', quantity: Number.NaN };
    }
    return {
      menu_item_id: item.menu_item_id,
      quantity: item.quantity
    };
  });
  if (normalizedItems.some(item => !UUID.test(item.menu_item_id) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 50)) {
    throw new Error('تأكد من الوجبات والكميات.');
  }
  if (new Set(normalizedItems.map(item => item.menu_item_id)).size !== normalizedItems.length) {
    throw new Error('اجمع الكمية للوجبة الواحدة في سطر واحد.');
  }
  const { data, error } = await client.functions.invoke('submit-order', {
    body: {
      restaurant_slug: slug,
      idempotency_key: requestKey,
      customer_name: name,
      customer_phone: phone,
      delivery_address: address.slice(0,500),
      notes: notes.trim().slice(0,1000),
      items: normalizedItems,
      ...(preview ? { preview: true } : {})
    }
  });
  if (error) throw new Error(error.message || 'تعذر إرسال الطلب.');
  if (typeof data?.order?.order_id !== 'string' || !UUID.test(data.order.order_id)) {
    throw new Error('لم يتم استلام تأكيد طلب صالح من الخادم.');
  }
  return data.order;
}
