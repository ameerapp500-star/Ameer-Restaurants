const SUBSCRIPTION_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function loadSubscriptionAdmin(client) {
  const { data, error } = await client.functions.invoke('platform-subscriptions', { method: 'GET' });
  if (error) {
    let message = error.message || 'تعذر تحميل الاشتراكات.';
    try { const body = await error.context?.json?.(); if (body?.error) message = body.error; } catch {}
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return { plans: data?.plans || [], subscriptions: data?.subscriptions || [], events: data?.events || [], payments: data?.payments || [] };
}

export async function saveSubscriptionPlan(client, plan) {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) {
    throw new Error('بيانات الخطة غير صالحة.');
  }
  const allowedFields = new Set([
    'id', 'name', 'code', 'description', 'billing_interval', 'currency',
    'price_minor', 'max_menu_items', 'max_staff', 'custom_domain_enabled',
    'features', 'is_active', 'sort_order'
  ]);
  if (Object.keys(plan).some(key => !allowedFields.has(key))) {
    throw new Error('تحتوي بيانات الخطة على حقول غير معتمدة.');
  }
  const payload = {
    action: 'save_plan',
    ...(plan.id !== undefined ? { id: plan.id } : {}),
    name: plan.name,
    code: plan.code,
    description: plan.description,
    billing_interval: plan.billing_interval,
    currency: plan.currency,
    price_minor: plan.price_minor,
    max_menu_items: plan.max_menu_items,
    max_staff: plan.max_staff,
    custom_domain_enabled: plan.custom_domain_enabled,
    features: plan.features,
    is_active: plan.is_active,
    sort_order: plan.sort_order
  };
  const { data, error } = await client.functions.invoke('platform-subscriptions', {
    method: 'POST', body: payload
  });
  if (error) {
    let message = error.message || 'تعذر حفظ الخطة.';
    try { const body = await error.context?.json?.(); if (body?.error) message = body.error; } catch {}
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data.plan;
}

export async function assignRestaurantTrial(client, restaurantId, planId, days) {
  if (typeof restaurantId !== 'string' || !SUBSCRIPTION_UUID.test(restaurantId) ||
      typeof planId !== 'string' || !SUBSCRIPTION_UUID.test(planId) ||
      !Number.isInteger(days) || days < 1 || days > 90) {
    throw new Error('بيانات التجربة المجانية غير صالحة.');
  }
  const { data, error } = await client.functions.invoke('platform-subscriptions', {
    method: 'POST', body: { action: 'assign_trial', restaurant_id: restaurantId, plan_id: planId, days }
  });
  if (error) {
    let message = error.message || 'تعذر إسناد التجربة.';
    try { const body = await error.context?.json?.(); if (body?.error) message = body.error; } catch {}
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  if (typeof data?.subscription_id !== 'string' || !SUBSCRIPTION_UUID.test(data.subscription_id)) {
    throw new Error('لم يتم تأكيد إسناد التجربة المجانية.');
  }
  return data;
}

export async function scheduleSubscriptionCancellation(client, subscriptionId) {
  if (typeof subscriptionId !== 'string' || !SUBSCRIPTION_UUID.test(subscriptionId)) {
    throw new Error('معرّف الاشتراك غير صالح.');
  }
  const { data, error } = await client.functions.invoke('platform-subscriptions', {
    method: 'POST', body: { action: 'schedule_cancellation', subscription_id: subscriptionId }
  });
  if (error) {
    let message = error.message || 'تعذر جدولة إلغاء الاشتراك.';
    try { const body = await error.context?.json?.(); if (body?.error) message = body.error; } catch {}
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  if (data?.cancel_at_period_end !== true) {
    throw new Error('لم يتم تأكيد جدولة إلغاء الاشتراك.');
  }
  return data;
}

export async function recordSubscriptionPayment(client, payment) {
  const allowedKeys = new Set(['subscription_id', 'idempotency_key', 'amount_minor', 'currency', 'payment_method', 'reference', 'notes']);
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const currencies = new Set(['IQD', 'USD', 'SAR', 'AED', 'KWD', 'EUR']);
  const methods = new Set(['cash', 'bank_transfer', 'zaincash', 'other']);
  if (!payment || typeof payment !== 'object' || Array.isArray(payment) ||
      Object.keys(payment).some(key => !allowedKeys.has(key)) ||
      typeof payment.subscription_id !== 'string' || !uuid.test(payment.subscription_id) ||
      typeof payment.idempotency_key !== 'string' || !uuid.test(payment.idempotency_key) ||
      !Number.isSafeInteger(payment.amount_minor) || payment.amount_minor <= 0 ||
      !currencies.has(payment.currency) || !methods.has(payment.payment_method) ||
      (payment.reference != null && (typeof payment.reference !== 'string' || payment.reference.length > 120)) ||
      (payment.notes != null && (typeof payment.notes !== 'string' || payment.notes.length > 500))) {
    throw new Error('بيانات الدفعة غير صالحة.');
  }
  const { data, error } = await client.functions.invoke('platform-subscriptions', { method: 'POST', body: { action: 'record_payment', ...payment } });
  if (error) { let message = error.message || 'تعذر تسجيل الدفعة.'; try { const body = await error.context?.json?.(); if (body?.error) message = body.error; } catch {} throw new Error(message); }
  if (data?.error) throw new Error(data.error);
  const paymentResult = data?.payment;
  if (!paymentResult || typeof paymentResult !== 'object' ||
      !SUBSCRIPTION_UUID.test(paymentResult.payment_id || '') ||
      paymentResult.subscription_id !== payment.subscription_id ||
      paymentResult.status !== 'active') {
    throw new Error('لم يتم تأكيد تسجيل الدفعة وتجديد الاشتراك.');
  }
  return paymentResult;
}
