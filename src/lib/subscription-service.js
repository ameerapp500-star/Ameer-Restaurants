export async function loadSubscriptionAdmin(client) {
  const { data, error } = await client.functions.invoke('platform-subscriptions', { method: 'GET' });
  if (error) {
    let message = error.message || 'تعذر تحميل الاشتراكات.';
    try { const body = await error.context?.json?.(); if (body?.error) message = body.error; } catch {}
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return { plans: data?.plans || [], subscriptions: data?.subscriptions || [], events: data?.events || [] };
}

export async function saveSubscriptionPlan(client, plan) {
  const { data, error } = await client.functions.invoke('platform-subscriptions', {
    method: 'POST', body: { action: 'save_plan', ...plan }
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
