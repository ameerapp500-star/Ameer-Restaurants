import './platform-admin.css';
import { formatCurrencyAmount } from './money.js';
import { signInWithEmail, signOut } from './auth-service.js';
import { loadSubscriptionAdmin, saveSubscriptionPlan, assignRestaurantTrial, scheduleSubscriptionCancellation, recordSubscriptionPayment } from './subscription-service.js';
import { getPaymentIdempotencyKey, clearPaymentIdempotencyKey } from './payment-idempotency.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date = value => new Date(value).toLocaleString('ar-IQ', { dateStyle: 'medium', timeStyle: 'short' });
const money = formatCurrencyAmount;
const formatBytes = value => { const bytes = Number(value); if (!Number.isFinite(bytes) || bytes < 0) return 'غير متاح'; if (bytes < 1024) return bytes + ' بايت'; const units = ['KB','MB','GB','TB']; let amount=bytes/1024, unit=0; while(amount>=1024 && unit<units.length-1){amount/=1024;unit++;} return new Intl.NumberFormat('ar-IQ',{maximumFractionDigits:2}).format(amount)+' '+units[unit]; };

export async function mountPlatformAdmin(client, root) {
  let user = null;
  let busy = false;
  let overview = null;
  let subscriptionData = null;
  let subscriptionLoadError = '';
  const message = text => { const node = root.querySelector('#platformMessage'); if (node) node.textContent = text || ''; };
  const frame = content => {
    root.innerHTML = `<main class="platform-admin" dir="rtl">
      <header class="platform-admin-head"><a href="/" class="platform-admin-brand">A<span>.</span> <small>AMEER RESTAURANTS</small></a><div><a href="/dashboard">لوحة المطعم</a>${user ? '<button id="platformLogout" type="button">تسجيل الخروج</button>' : ''}</div></header>
      <div id="platformMessage" role="status" class="platform-message"></div>${content}
    </main>`;
    root.querySelector('#platformLogout')?.addEventListener('click', async () => {
      try { await signOut(client); user = null; overview = null; login(); } catch (error) { message(error.message); }
    });
  };
  function login() {
    frame(`<section class="platform-login"><div class="platform-kicker">RESTRICTED ACCESS</div><h1>إدارة المنصة</h1><p>هذه اللوحة مخصصة لمدير أمير للمطاعم فقط.</p>
      <form id="platformLogin"><label>البريد الإلكتروني<input name="email" type="email" autocomplete="username" required></label>
      <label>كلمة المرور<input name="password" type="password" autocomplete="current-password" required></label>
      <button type="submit" ${busy ? 'disabled' : ''}>تسجيل الدخول</button></form>
    </section>`);
    root.querySelector('#platformLogin')?.addEventListener('submit', async event => {
      event.preventDefault(); if (busy) return; busy = true;
      try { const data = Object.fromEntries(new FormData(event.currentTarget)); await signInWithEmail(client, data); await load(); }
      catch (error) { message(error.message); }
      finally { busy = false; }
    });
  }
  function dashboard() {
    frame(`<section class="platform-title"><div><div class="platform-kicker">RESTAURANT APPROVAL CENTER</div><h1>طلبات إنشاء مواقع المطاعم</h1><p>راجع الطلبات ووافق عليها أو ارفضها. وتابع الخطط والاشتراكات والدفعات من القسم أدناه.</p></div><button id="platformRefresh" type="button">تحديث البيانات</button></section>
      <section class="platform-stats">
        <article><small>كل المطاعم</small><strong>${overview.stats?.restaurants ?? 0}</strong></article>
        <article><small>منشورة</small><strong>${overview.stats?.published ?? 0}</strong></article>
        <article><small>مسودات</small><strong>${overview.stats?.drafts ?? 0}</strong></article>
        <article><small>موقوفة</small><strong>${overview.stats?.suspended ?? 0}</strong></article>
        <article><small>الطلبات</small><strong>${overview.stats?.orders ?? 0}</strong></article>
      </section>
      <section class="platform-list platform-usage">
        <div class="platform-list-head"><h2>مراقبة استهلاك المنصة</h2><small>${overview.usage?.collected_at ? 'آخر تحديث: '+esc(date(overview.usage.collected_at)) : 'بيانات القياس غير مكتملة'}</small></div>
        <div class="platform-usage-grid">
          <article><small>حجم قاعدة البيانات</small><strong>${formatBytes(overview.usage?.database_bytes)}</strong><span>الحجم الفعلي لقاعدة PostgreSQL</span></article>
          <article><small>جداول المنصة العامة</small><strong>${formatBytes(overview.usage?.public_tables_bytes)}</strong><span>يشمل الفهارس وTOAST</span></article>
          <article><small>صور وملفات المطاعم</small><strong>${formatBytes(overview.usage?.storage_bytes)}</strong><span>${Number.isFinite(Number(overview.usage?.storage_objects)) ? Number(overview.usage.storage_objects).toLocaleString('ar-IQ')+' ملف' : 'عدد الملفات غير متاح'}</span></article>
          <article><small>المطاعم المسجلة</small><strong>${Number(overview.stats?.restaurants ?? 0).toLocaleString('ar-IQ')}</strong><span>منها منشور: ${Number(overview.stats?.published ?? 0).toLocaleString('ar-IQ')}</span></article>
          <article><small>الطلبات المسجلة</small><strong>${Number(overview.stats?.orders ?? 0).toLocaleString('ar-IQ')}</strong><span>العدد الفعلي من قاعدة البيانات</span></article>
          <article><small>نقل البيانات (Bandwidth)</small><strong>غير متاح حالياً</strong><span>يتطلب قياس مزود الخدمة وصلاحية API</span></article>
        </div>
${Array.isArray(overview.usage?.per_restaurant) && overview.usage.per_restaurant.length ? '<div class="platform-usage-table-wrap"><h3>استهلاك كل مطعم</h3><table class="platform-usage-table"><thead><tr><th>المطعم</th><th>الصور</th><th>حجم الصور</th><th>الوجبات</th><th>الموظفون</th><th>الطلبات</th></tr></thead><tbody>'+overview.usage.per_restaurant.map(item=>'<tr><td><strong>'+esc(item.restaurant_name)+'</strong><small>/'+esc(item.restaurant_slug)+'</small></td><td>'+Number(item.storage_objects||0).toLocaleString('ar-IQ')+'</td><td>'+formatBytes(item.storage_bytes)+'</td><td>'+Number(item.menu_items||0).toLocaleString('ar-IQ')+'</td><td>'+Number(item.staff_count||0).toLocaleString('ar-IQ')+'</td><td>'+Number(item.orders_count||0).toLocaleString('ar-IQ')+'</td></tr>').join('')+'</tbody></table></div>' : '<p class="platform-usage-empty">لا توجد بيانات تفصيلية للمطاعم بعد.</p>'}
        <div class="platform-usage-notes">
          <p><strong>حدود الخطة والحصة المتبقية:</strong> غير متاحة من واجهات الربط الحالية؛ لن نعرض حداً تقديرياً على أنه حقيقي.</p>
          <p><strong>التنبيهات 70% / 85% / 95%:</strong> تتطلب حصة موثقة لكل مورد؛ لن نحسب نسبة دون حد رسمي.</p>
          <p><strong>الموارد الخلفية:</strong> لا توجد حالياً قراءة موثوقة لاستهلاك CPU أو Edge compute من ربط المشروع.</p>
          <p><strong>حالة القياس:</strong> ${overview.usage?.status === 'available' ? 'تم جلب قياسات قاعدة البيانات والتخزين بنجاح.' : 'تعذر جلب القياسات: '+esc(overview.usage?.reason || 'ترحيل القياسات غير منشور بعد.')}</p>
        </div>
      </section>
      <section class="platform-list">
        <div class="platform-list-head"><h2>إدارة المطاعم</h2><small>آخر 100 مطعم</small></div>
        ${(overview.restaurants || []).length ? overview.restaurants.map(r => `<article class="platform-restaurant">
          <div class="platform-restaurant-main"><strong>${esc(r.name)}</strong><a href="/r/${encodeURIComponent(r.slug)}" target="_blank" rel="noopener">/${esc(r.slug)}</a><small>${date(r.created_at)} · ${esc(String(r.owner_user_id || '').slice(0,8))}</small></div>
          <span class="platform-status ${esc(r.status)}">${r.status==='published'?'منشور':r.status==='suspended'?'موقوف':'مسودة'}</span>
          <div class="platform-actions">${r.status==='suspended' ? `<button data-restore="${r.id}" type="button">إعادة كمسودة</button>` : `<button data-suspend="${r.id}" type="button" ${r.status==='draft'?'class="muted"':''}>إيقاف الموقع</button>`}</div>
        </article>`).join('') : '<p class="platform-empty">لا توجد مطاعم بعد.</p>'}
      </section>
      <section class="platform-list platform-audit">
        <div class="platform-list-head"><h2>سجل العمليات الإدارية</h2><small>آخر 30 عملية</small></div>
        ${(overview.audit || []).length ? overview.audit.map(item => `<article class="platform-audit-row">
          <div><strong>${item.action === 'restaurant_suspended' ? 'إيقاف مطعم' : 'إرجاع مطعم كمسودة'}</strong><a href="/r/${encodeURIComponent(item.restaurant_slug)}" target="_blank" rel="noopener">${esc(item.restaurant_name)}</a></div>
          <small>${esc(item.previous_status)} ← ${esc(item.new_status)} · المدير ${esc(String(item.actor_user_id || '').slice(0,8))} · ${date(item.created_at)}</small>
        </article>`).join('') : '<p class="platform-empty">لا توجد عمليات إدارية مسجلة بعد.</p>'}
      </section>
      <section class="platform-list platform-applications"><div class="platform-list-head"><h2>طلبات بانتظار المراجعة</h2><small>${(overview.applications||[]).length} طلب</small></div>
      ${(overview.applications||[]).length ? overview.applications.map(a=>`<article class="platform-application">
        <div class="platform-application-main"><strong>${esc(a.business_name)}</strong><small>${esc(a.business_type)} · ${esc(a.city)} · ${esc(a.address)}</small><small>هاتف: ${esc(a.phone)} · ${date(a.created_at)}</small><p>${esc(a.proof_notes)}</p>${a.evidence_url?`<a href="${esc(a.evidence_url)}" target="_blank" rel="noopener">فتح رابط الإثبات ↗</a>`:'<small>لا يوجد رابط إثبات مرفق.</small>'}</div>
        <div class="platform-application-actions"><button type="button" data-approve-application="${a.id}">موافقة وتفعيل</button><button type="button" class="platform-reject" data-reject-application="${a.id}">رفض الطلب</button></div>
      </article>`).join('') : '<p class="platform-empty">لا توجد طلبات جديدة بانتظار المراجعة.</p>'}
      </section>
      <section class="platform-list platform-subscriptions">
        <div class="platform-list-head"><h2>الخطط والاشتراكات</h2><small>إدارة تجارب المطاعم والخطط</small></div>
        ${subscriptionLoadError ? `<p class="platform-empty">${esc(subscriptionLoadError)}</p>` : ''}
        ${subscriptionData ? '<div class="platform-stats platform-subscription-stats">' +
          '<article><small>اشتراكات فعّالة</small><strong>' + (subscriptionData.subscriptions || []).filter(item => item.status === "active").length + '</strong></article>' +
          '<article><small>فترات تجريبية</small><strong>' + (subscriptionData.subscriptions || []).filter(item => item.status === "trialing").length + '</strong></article>' +
          '<article><small>متأخرة</small><strong>' + (subscriptionData.subscriptions || []).filter(item => item.status === "past_due").length + '</strong></article>' +
          '<article><small>منتهية أو ملغاة</small><strong>' + (subscriptionData.subscriptions || []).filter(item => ["expired","cancelled"].includes(item.status)).length + '</strong></article>' +
          '<article><small>الخطط المفعّلة</small><strong>' + (subscriptionData.plans || []).filter(plan => plan.is_active).length + '</strong></article></div>' +
          '<p class="platform-revenue-note">تُسجّل الدفعات يدوياً بعد استلام المبلغ فعلياً. لا توجد بوابة دفع إلكترونية مربوطة.</p>' : ''}
        <div class="platform-plan-grid">
          ${(subscriptionData?.plans || []).map(p => `<article class="platform-plan"><strong>${esc(p.name)}</strong><small>${esc(p.code)} · ${p.billing_interval === 'year' ? 'سنوي' : 'شهري'}</small><b>${esc(money(p.price_minor, p.currency))}</b><small>${p.is_active ? 'مفعّلة' : 'مخفية'}</small><button type="button" data-edit-plan="${p.id}">تعديل الخطة</button></article>`).join('') || '<p class="platform-empty">لا توجد خطط بعد. أنشئ أول خطة من النموذج.</p>'}
        </div>
        <form id="platformPlanForm" class="platform-plan-form">
          <h3 id="platformPlanFormTitle">إنشاء خطة جديدة</h3><input type="hidden" name="id">
          <label>اسم الخطة<input name="name" required minlength="2" maxlength="80" placeholder="الخطة الأساسية"></label>
          <label>رمز الخطة<input name="code" required pattern="[a-z0-9][a-z0-9_-]{1,39}" placeholder="basic"></label>
          <label>الوصف<input name="description" maxlength="500"></label>
          <label>مزايا الخطة، افصل بينها بفاصلة<input name="features" maxlength="1200" placeholder="دعم فني، دومين مخصص"></label>
          <label>ترتيب العرض<input name="sort_order" type="number" step="1" value="0"></label>
          <label>الفترة<select name="billing_interval"><option value="month">شهري</option><option value="year">سنوي</option></select></label>
          <label>العملة<select name="currency"><option>IQD</option><option>USD</option><option>SAR</option><option>AED</option><option>KWD</option><option>EUR</option></select></label>
          <label>السعر بوحدة العملة الصغرى<input name="price_minor" type="number" min="0" step="1" required value="0"></label>
          <label>أقصى عدد وجبات<input name="max_menu_items" type="number" min="0" step="1" placeholder="اتركه فارغاً بلا حد"></label>
          <label>أقصى عدد موظفين<input name="max_staff" type="number" min="0" step="1" placeholder="اتركه فارغاً بلا حد"></label>
          <label class="platform-check"><input name="custom_domain_enabled" type="checkbox"> دومين مخصص</label>
          <label class="platform-check"><input name="is_active" type="checkbox" checked> الخطة ظاهرة</label>
          <div class="platform-plan-form-actions"><button type="submit">حفظ الخطة</button><button id="platformPlanCancel" type="button" class="muted" hidden>إلغاء التعديل</button></div>
        </form>
        <form id="platformTrialForm" class="platform-plan-form">
          <h3>منح فترة تجريبية لمطعم</h3>
          <label>المطعم<select name="restaurant_id" required>${(overview.restaurants || []).map(r => `<option value="${r.id}">${esc(r.name)} · ${esc(r.slug)}</option>`).join('')}</select></label>
          <label>الخطة<select name="plan_id" required>${(subscriptionData?.plans || []).filter(p => p.is_active).map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>
          <label>عدد الأيام<input name="days" type="number" min="1" max="90" value="7" required></label>
          <button type="submit" ${!(subscriptionData?.plans || []).some(p => p.is_active) || !(overview.restaurants || []).length ? 'disabled' : ''}>منح تجربة</button>
        </form>
        <h3>الاشتراكات الحالية</h3>
        ${(subscriptionData?.subscriptions || []).map(s => `<article class="platform-audit-row"><div><strong>${esc(s.restaurant_name)}</strong><small>${esc(s.plan_name)} · ${esc(s.status)}${s.cancel_at_period_end ? " · الإلغاء مجدول" : ""}</small></div><div><small>${s.current_period_end ? "ينتهي: "+date(s.current_period_end) : "دون تاريخ انتهاء"}</small>${["trialing","active","past_due"].includes(s.status) && !s.cancel_at_period_end ? `<button type="button" data-cancel-subscription="${s.subscription_id}">إلغاء بنهاية الفترة</button>` : ""}</div></article>`).join("") || '<p class="platform-empty">لا توجد اشتراكات مسجلة.</p>'}
        <h3>تسجيل دفعة وتجديد اشتراك</h3>
        <p class="platform-revenue-note">سجّل الدفعة فقط بعد استلامها. يجب أن يطابق المبلغ سعر الخطة والعملة.</p>
        ${(subscriptionData?.subscriptions || []).filter(s => ['trialing','active','past_due','expired'].includes(s.status)).map(s => { const p=(subscriptionData?.plans || []).find(plan=>plan.id===s.plan_id); if(!p) return ''; return '<form class="platform-payment-form" data-payment-form="'+s.subscription_id+'"><strong>'+esc(s.restaurant_name)+' · '+esc(s.plan_name)+' · '+esc(s.status)+'</strong><label>المبلغ حسب سعر الخطة<input name="amount_minor" type="number" min="1" step="1" required readonly value="'+p.price_minor+'"></label><label>العملة<input value="'+esc(p.currency)+'" readonly></label><label>طريقة الدفع<select name="payment_method"><option value="cash">نقداً</option><option value="bank_transfer">تحويل مصرفي</option><option value="zaincash">زين كاش</option><option value="other">أخرى</option></select></label><label>رقم الوصل أو المرجع<input name="reference" maxlength="120" placeholder="اختياري"></label><label>ملاحظات<input name="notes" maxlength="500" placeholder="اختياري"></label><button type="submit">تأكيد استلام الدفعة وتجديد الاشتراك</button></form>'; }).join('') || '<p class="platform-empty">لا توجد اشتراكات قابلة للتجديد.</p>'}
        <h3>سجل الدفعات المستلمة</h3>
        ${(subscriptionData?.payments || []).map(p => '<article class="platform-audit-row"><div><strong>'+esc(p.restaurant_name)+' · '+esc(money(p.amount_minor,p.currency))+'</strong><small>'+esc(({cash:'نقداً',bank_transfer:'تحويل مصرفي',zaincash:'زين كاش',other:'أخرى'})[p.payment_method] || p.payment_method)+(p.reference ? ' · المرجع: '+esc(p.reference) : '')+'</small></div><small>'+date(p.received_at)+'</small></article>').join('') || '<p class="platform-empty">لا توجد دفعات مسجلة بعد.</p>'}
        <h3>سجل أحداث الاشتراكات</h3>
        ${(subscriptionData?.events || []).map(e => `<article class="platform-audit-row"><div><strong>${esc(e.restaurant_name)}</strong><small>${esc(e.event_type)} · ${esc(e.previous_status || '—')} ← ${esc(e.new_status || '—')}</small></div><small>${date(e.created_at)}</small></article>`).join('') || '<p class="platform-empty">لا توجد أحداث بعد.</p>'}
      </section>`);
    root.querySelector('#platformRefresh')?.addEventListener('click', load);
    const planForm = root.querySelector('#platformPlanForm');
    const resetPlanForm = () => {
      planForm?.reset();
      if (planForm) planForm.elements.id.value = '';
      const heading = root.querySelector('#platformPlanFormTitle');
      if (heading) heading.textContent = 'إنشاء خطة جديدة';
      const submit = planForm?.querySelector('button[type="submit"]');
      if (submit) submit.textContent = 'حفظ الخطة';
      const cancel = root.querySelector('#platformPlanCancel');
      if (cancel) cancel.hidden = true;
    };
    root.querySelectorAll('[data-edit-plan]').forEach(button => button.addEventListener('click', () => {
      const plan = (subscriptionData?.plans || []).find(item => item.id === button.dataset.editPlan);
      if (!plan || !planForm) return;
      planForm.elements.id.value = plan.id;
      planForm.elements.name.value = plan.name || '';
      planForm.elements.code.value = plan.code || '';
      planForm.elements.description.value = plan.description || '';
      planForm.elements.features.value = (plan.features || []).join(', ');
      planForm.elements.sort_order.value = plan.sort_order ?? 0;
      planForm.elements.billing_interval.value = plan.billing_interval;
      planForm.elements.currency.value = plan.currency;
      planForm.elements.price_minor.value = plan.price_minor;
      planForm.elements.max_menu_items.value = plan.max_menu_items ?? '';
      planForm.elements.max_staff.value = plan.max_staff ?? '';
      planForm.elements.custom_domain_enabled.checked = !!plan.custom_domain_enabled;
      planForm.elements.is_active.checked = !!plan.is_active;
      const heading = root.querySelector('#platformPlanFormTitle');
      if (heading) heading.textContent = 'تعديل الخطة';
      const submit = planForm.querySelector('button[type="submit"]');
      if (submit) submit.textContent = 'حفظ التعديلات';
      const cancel = root.querySelector('#platformPlanCancel');
      if (cancel) cancel.hidden = false;
      planForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }));
    root.querySelector('#platformPlanCancel')?.addEventListener('click', resetPlanForm);
    resetPlanForm();
    root.querySelector('#platformPlanForm')?.addEventListener('submit', async event => {
      event.preventDefault(); if (busy) return; busy = true;
      try {
        const form = event.currentTarget; const raw = Object.fromEntries(new FormData(form));
        await saveSubscriptionPlan(client, {
          ...(raw.id ? { id: raw.id } : {}),
          name: raw.name, code: raw.code, description: raw.description || '',
          billing_interval: raw.billing_interval, currency: raw.currency,
          price_minor: Number(raw.price_minor),
          max_menu_items: raw.max_menu_items === '' ? null : Number(raw.max_menu_items),
          max_staff: raw.max_staff === '' ? null : Number(raw.max_staff),
          custom_domain_enabled: form.elements.custom_domain_enabled.checked,
          is_active: form.elements.is_active.checked, sort_order: Number(raw.sort_order || 0),
          features: String(raw.features || '').split(',').map(item => item.trim()).filter(Boolean)
        });
        message('تم حفظ الخطة.'); await load();
      } catch (error) { message(error.message); } finally { busy = false; }
    });
    root.querySelectorAll('[data-payment-form]').forEach(form => form.addEventListener('submit', async event => {
      event.preventDefault(); if (busy) return;
      const subscriptionId=form.dataset.paymentForm;
      const sub=(subscriptionData?.subscriptions || []).find(item=>item.subscription_id===subscriptionId);
      const plan=(subscriptionData?.plans || []).find(item=>item.id===sub?.plan_id);
      if (!sub || !plan) { message('تعذر تحديد الاشتراك أو الخطة.'); return; }
      if (!window.confirm('هل استلمت المبلغ فعلياً؟ سيُسجل كدفعة مستلمة ويُجدد الاشتراك.')) return;
      busy=true; const raw=Object.fromEntries(new FormData(form));
      const payment = {
        subscription_id: subscriptionId,
        amount_minor: Number(raw.amount_minor),
        currency: plan.currency,
        payment_method: raw.payment_method,
        reference: raw.reference,
        notes: raw.notes
      };
      try {
        let paymentStorage = null;
        try { paymentStorage = window.sessionStorage; } catch {}
        const idempotency = getPaymentIdempotencyKey({
          storage: paymentStorage,
          subscriptionId,
          payment,
          currentFingerprint: form.dataset.paymentIdempotencyFingerprint,
          currentKey: form.dataset.paymentIdempotencyKey
        });
        form.dataset.paymentIdempotencyFingerprint = idempotency.fingerprint;
        form.dataset.paymentIdempotencyKey = idempotency.key;
        await recordSubscriptionPayment(client, { ...payment, idempotency_key: idempotency.key });
        clearPaymentIdempotencyKey(paymentStorage, subscriptionId, idempotency.fingerprint);
        delete form.dataset.paymentIdempotencyKey;
        delete form.dataset.paymentIdempotencyFingerprint;
        message('تم تسجيل الدفعة وتجديد الاشتراك بنجاح.');
        await load();
      } catch(error) { message(error.message); } finally { busy=false; }
    }));
    root.querySelectorAll('[data-cancel-subscription]').forEach(button => button.addEventListener('click', async () => {
      if (busy || !window.confirm('سيبقى الاشتراك فعالاً حتى نهاية الفترة الحالية، ثم ينتهي. هل تريد المتابعة؟')) return;
      busy = true;
      try {
        await scheduleSubscriptionCancellation(client, button.dataset.cancelSubscription);
        message('تم جدولة الإلغاء بنهاية الفترة.');
        await load();
      } catch (error) { message(error.message); }
      finally { busy = false; }
    }));
    root.querySelector('#platformTrialForm')?.addEventListener('submit', async event => {
      event.preventDefault(); if (busy) return; busy = true;
      try {
        const raw = Object.fromEntries(new FormData(event.currentTarget));
        await assignRestaurantTrial(client, raw.restaurant_id, raw.plan_id, Number(raw.days));
        message('تم منح الفترة التجريبية.'); await load();
      } catch (error) { message(error.message); } finally { busy = false; }
    });
    root.querySelectorAll('[data-approve-application]').forEach(button => button.addEventListener('click', () => reviewApplication(button.dataset.approveApplication, 'approve_application')));
    root.querySelectorAll('[data-reject-application]').forEach(button => button.addEventListener('click', () => {
      const note = window.prompt('اكتب سبب الرفض أو المعلومات الناقصة (اختياري):');
      if (note === null) return;
      reviewApplication(button.dataset.rejectApplication, 'reject_application', note);
    }));
    root.querySelectorAll('[data-suspend]').forEach(button => button.addEventListener('click', () => changeStatus(button.dataset.suspend, 'suspend')));
    root.querySelectorAll('[data-restore]').forEach(button => button.addEventListener('click', () => changeStatus(button.dataset.restore, 'restore')));
  }
  async function invoke(method, body) {
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError || !sessionData.session?.access_token) throw new Error('انتهت الجلسة. سجّل الدخول مجدداً.');
    const { data, error } = await client.functions.invoke('platform-admin', { method, body });
    if (error) {
      let detail = error.message || 'تعذر الاتصال بخدمة الإدارة.';
      try { const payload = await error.context?.json?.(); if (payload?.error) detail = payload.error; } catch {}
      throw new Error(detail);
    }
    if (data?.error) throw new Error(data.error);
    return data;
  }
  async function reviewApplication(id, action, reviewNote = '') {
    if (busy) return;
    const label = action === 'approve_application'
      ? 'الموافقة على طلب هذا المطعم؟ سيُسمح لصاحبه بإنشاء موقع واحد.'
      : 'رفض طلب إنشاء موقع المطعم؟';
    if (!window.confirm(label)) return;
    busy = true; message('جاري تحديث طلب المطعم...');
    try {
      await invoke('POST', { application_id: id, action, ...(reviewNote ? { review_note: reviewNote } : {}) });
      await load();
      message(action === 'approve_application' ? 'تمت الموافقة. أصبح بإمكان صاحب المطعم إنشاء موقعه.' : 'تم رفض الطلب وتسجيل الملاحظة.');
    } catch (error) { message(error.message); }
    finally { busy = false; }
  }
  async function changeStatus(id, action) {
    if (busy) return;
    const label = action === 'suspend' ? 'إيقاف هذا الموقع؟ لن يتمكن الزبائن من فتحه أو إرسال طلبات إليه.' : 'إعادة هذا الموقع كمسودة؟ لن يعود منشوراً تلقائياً.';
    if (!window.confirm(label)) return;
    busy = true; message('جاري تنفيذ الإجراء...');
    try { await invoke('POST', { restaurant_id: id, action }); await load(); message('تم تنفيذ الإجراء وتسجيله.'); }
    catch (error) { message(error.message); }
    finally { busy = false; }
  }
  async function load() {
    frame('<section class="platform-loading">جاري تحميل لوحة الإدارة…</section>');
    try {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      user = sessionData.session?.user || null;
      if (!user) { login(); return; }
      overview = await invoke('GET');
      try { subscriptionData = await loadSubscriptionAdmin(client); subscriptionLoadError = ''; }
      catch (error) { subscriptionData = null; subscriptionLoadError = 'خدمة الاشتراكات غير منشورة أو غير مهيأة بعد: ' + error.message; }
      dashboard();
    }
    catch (error) {
      frame(`<section class="platform-denied"><h1>تعذر فتح لوحة الإدارة</h1><p>${esc(error.message)}</p><div class="platform-denied-actions"><button id="platformRetry" type="button">إعادة المحاولة</button><button id="platformSwitchAccount" type="button" class="muted">تسجيل الخروج وتبديل الحساب</button></div></section>`);
      root.querySelector('#platformRetry')?.addEventListener('click', load);
      root.querySelector('#platformSwitchAccount')?.addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        try {
          await signOut(client);
          user = null;
          overview = null;
          subscriptionData = null;
          subscriptionLoadError = '';
          login();
        } catch (signOutError) {
          const detail = root.querySelector('.platform-denied p');
          if (detail) detail.textContent = signOutError.message || 'تعذر تسجيل الخروج.';
        } finally {
          busy = false;
        }
      });
    }
  }
  if (!client) {
    frame('<section class="platform-denied"><h1>المنصة غير مهيأة بعد</h1><p>يلزم إعداد مشروع Supabase مستقل قبل تفعيل لوحة الإدارة.</p></section>');
    return;
  }
  await load();
}

