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
  const { data, error } = await client.functions.invoke('platform-subscriptions', {
    method: 'POST', body: { action: 'assign_trial', restaurant_id: restaurantId, plan_id: planId, days }
  });
  if (error) {
    let message = error.message || 'تعذر إسناد التجربة.';
    try { const body = await error.context?.json?.(); if (body?.error) message = body.error; } catch {}
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function scheduleSubscriptionCancellation(client, subscriptionId) {
  const { data, error } = await client.functions.invoke('platform-subscriptions', {
    method: 'POST', body: { action: 'schedule_cancellation', subscription_id: subscriptionId }
  });
  if (error) {
    let message = error.message || 'تعذر جدولة إلغاء الاشتراك.';
    try { const body = await error.context?.json?.(); if (body?.error) message = body.error; } catch {}
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function recordSubscriptionPayment(client, payment) {
  const { data, error } = await client.functions.invoke('platform-subscriptions', { method: 'POST', body: { action: 'record_payment', ...payment } });
  if (error) { let message = error.message || 'تعذر تسجيل الدفعة.'; try { const body = await error.context?.json?.(); if (body?.error) message = body.error; } catch {} throw new Error(message); }
  if (data?.error) throw new Error(data.error);
  return data.payment;
}
