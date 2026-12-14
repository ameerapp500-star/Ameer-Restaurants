import './platform-admin.css';
import { signInWithEmail, signOut } from './auth-service.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date = value => new Date(value).toLocaleString('ar-IQ', { dateStyle: 'medium', timeStyle: 'short' });

export async function mountPlatformAdmin(client, root) {
  let user = null;
  let busy = false;
  let overview = null;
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
    const s = overview.stats;
    frame(`<section class="platform-title"><div><div class="platform-kicker">PLATFORM CONTROL CENTER</div><h1>إدارة أمير للمطاعم</h1><p>نظرة عامة على المواقع وحالة المنصة.</p></div><button id="platformRefresh" type="button">تحديث البيانات</button></section>
      <section class="platform-stats">
        <article><small>كل المطاعم</small><strong>${s.restaurants}</strong></article><article><small>منشورة</small><strong>${s.published}</strong></article>
        <article><small>مسودات</small><strong>${s.drafts}</strong></article><article><small>موقوفة</small><strong>${s.suspended}</strong></article><article><small>الطلبات</small><strong>${s.orders}</strong></article>
      </section>
      <section class="platform-list"><div class="platform-list-head"><h2>إدارة المطاعم</h2><small>آخر 100 مطعم</small></div>
      ${overview.restaurants.length ? overview.restaurants.map(r => `<article class="platform-restaurant">
        <div class="platform-restaurant-main"><strong>${esc(r.name)}</strong><a href="/r/${encodeURIComponent(r.slug)}" target="_blank" rel="noopener">/${esc(r.slug)}</a><small>${date(r.created_at)} · ${esc(r.owner_user_id.slice(0,8))}</small></div>
        <span class="platform-status ${esc(r.status)}">${r.status==='published'?'منشور':r.status==='suspended'?'موقوف':'مسودة'}</span>
        <div class="platform-actions">${r.status==='suspended' ? `<button data-restore="${r.id}" type="button">إعادة كمسودة</button>` : `<button data-suspend="${r.id}" type="button" ${r.status==='draft'?'class="muted"':''}>إيقاف الموقع</button>`}</div>
      </article>`).join('') : '<p class="platform-empty">لا توجد مطاعم بعد.</p>'}
      </section>
      <section class="platform-list platform-audit"><div class="platform-list-head"><h2>سجل العمليات الإدارية</h2><small>آخر 30 عملية</small></div>
      ${overview.audit?.length ? overview.audit.map(item => `<article class="platform-audit-row">
        <div><strong>${item.action === 'restaurant_suspended' ? 'إيقاف مطعم' : 'إرجاع مطعم كمسودة'}</strong><a href="/r/${encodeURIComponent(item.restaurant_slug)}" target="_blank" rel="noopener">${esc(item.restaurant_name)}</a></div>
        <small>${esc(item.previous_status)} ← ${esc(item.new_status)} · المدير ${esc(item.actor_user_id.slice(0,8))} · ${date(item.created_at)}</small>
      </article>`).join('') : '<p class="platform-empty">لا توجد عمليات إدارية مسجلة بعد.</p>'}
      </section>`);
    root.querySelector('#platformRefresh')?.addEventListener('click', load);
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
      overview = await invoke('GET'); dashboard();
    }
    catch (error) {
      frame(`<section class="platform-denied"><h1>تعذر فتح لوحة الإدارة</h1><p>${esc(error.message)}</p><button id="platformRetry" type="button">إعادة المحاولة</button></section>`);
      root.querySelector('#platformRetry')?.addEventListener('click', load);
    }
  }
  if (!client) {
    frame('<section class="platform-denied"><h1>المنصة غير مهيأة بعد</h1><p>يلزم إعداد مشروع Supabase مستقل قبل تفعيل لوحة الإدارة.</p></section>');
    return;
  }
  await load();
}
