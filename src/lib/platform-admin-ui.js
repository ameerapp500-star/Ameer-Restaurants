import './platform-admin.css';
import { signInWithEmail, signOut } from './auth-service.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date = value => new Date(value).toLocaleString('ar-IQ', { dateStyle: 'medium', timeStyle: 'short' });

export async function mountPlatformAdmin(client, root) {
  let user = null;
  let busy = false;
  let applications = [];
  const message = value => {
    const node = root.querySelector('#platformMessage');
    if (node) node.textContent = value || '';
  };
  const frame = content => {
    root.innerHTML = `<main class="platform-admin" dir="rtl">
      <header class="platform-admin-head">
        <a href="/" class="platform-admin-brand">A<span>.</span> <small>AMEER RESTAURANTS</small></a>
        <div>${user ? `<span class="platform-admin-email">${esc(user.email)}</span><button id="platformLogout" type="button">تسجيل الخروج</button>` : '<a href="/">الموقع الرئيسي</a>'}</div>
      </header>
      <div id="platformMessage" role="status" class="platform-message"></div>
      ${content}
    </main>`;
    root.querySelector('#platformLogout')?.addEventListener('click', async () => {
      try { await signOut(client); user = null; applications = []; login(); }
      catch (error) { message(error.message); }
    });
  };
  function login() {
    frame(`<section class="platform-login">
      <div class="platform-kicker">AMEER RESTAURANTS · ADMIN</div>
      <h1>مراجعة طلبات المطاعم</h1>
      <p>لوحة خاصة بمدير المنصة لقبول طلبات إنشاء مواقع المطاعم أو رفضها.</p>
      <form id="platformLogin">
        <label>البريد الإلكتروني<input name="email" type="email" autocomplete="username" required></label>
        <label>كلمة المرور<input name="password" type="password" autocomplete="current-password" required></label>
        <button type="submit" ${busy ? 'disabled' : ''}>دخول الإدارة</button>
      </form>
    </section>`);
    root.querySelector('#platformLogin')?.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy) return;
      busy = true;
      try {
        const credentials = Object.fromEntries(new FormData(event.currentTarget));
        await signInWithEmail(client, credentials);
        await load();
      } catch (error) { message(error.message); }
      finally { busy = false; }
    });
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
  function dashboard() {
    frame(`<section class="platform-title">
      <div><div class="platform-kicker">RESTAURANT APPROVAL CENTER</div><h1>طلبات إنشاء مواقع المطاعم</h1>
      <p>وافق على طلب المطعم حتى يتمكن صاحبه من إنشاء موقعه وإدارته بنفسه، أو ارفض الطلب.</p></div>
      <button id="platformRefresh" type="button">تحديث الطلبات</button>
    </section>
    <section class="platform-list platform-applications">
      <div class="platform-list-head"><h2>الطلبات بانتظار المراجعة</h2><small>${applications.length} طلب</small></div>
      ${applications.length ? applications.map(a => `<article class="platform-application">
        <div class="platform-application-main">
          <strong>${esc(a.business_name)}</strong>
          <small>${esc(a.business_type)} · ${esc(a.city)}</small>
          <small>العنوان: ${esc(a.address)}</small>
          <small>الهاتف: ${esc(a.phone)}</small>
          <small>تاريخ الطلب: ${date(a.created_at)}</small>
          <p>${esc(a.proof_notes)}</p>
          ${a.evidence_url ? `<a href="${esc(a.evidence_url)}" target="_blank" rel="noopener">فتح رابط الإثبات</a>` : '<small>لا يوجد رابط إثبات مرفق.</small>'}
        </div>
        <div class="platform-application-actions">
          <button type="button" data-approve="${a.id}">تأكيد وتفعيل الطلب</button>
          <button type="button" class="platform-reject" data-reject="${a.id}">رفض الطلب</button>
        </div>
      </article>`).join('') : '<p class="platform-empty">ماكو طلبات جديدة حالياً.</p>'}
    </section>`);
    root.querySelector('#platformRefresh')?.addEventListener('click', load);
    root.querySelectorAll('[data-approve]').forEach(button => button.addEventListener('click', () => review(button.dataset.approve, 'approve_application')));
    root.querySelectorAll('[data-reject]').forEach(button => button.addEventListener('click', () => {
      const note = window.prompt('سبب الرفض (اختياري):');
      if (note !== null) review(button.dataset.reject, 'reject_application', note);
    }));
  }
  async function review(id, action, note = '') {
    if (busy) return;
    const approving = action === 'approve_application';
    if (!window.confirm(approving
      ? 'تأكيد الموافقة؟ بعد الموافقة يستطيع مدير المطعم إنشاء موقعه وإدارته بنفسه.'
      : 'تأكيد رفض طلب هذا المطعم؟')) return;
    busy = true;
    message('جاري حفظ القرار...');
    try {
      await invoke('POST', { application_id: id, action, ...(note ? { review_note: note } : {}) });
      await load();
      message(approving ? 'تمت الموافقة. أصبح بإمكان مدير المطعم إنشاء موقعه.' : 'تم رفض الطلب.');
    } catch (error) { message(error.message); }
    finally { busy = false; }
  }
  async function load() {
    frame('<section class="platform-loading">جاري تحميل طلبات المطاعم…</section>');
    try {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      user = data.session?.user || null;
      if (!user) { login(); return; }
      const result = await invoke('GET');
      applications = result.applications || [];
      dashboard();
    } catch (error) {
      frame(`<section class="platform-denied"><h1>تعذر فتح لوحة الإدارة</h1><p>${esc(error.message)}</p>
        <button id="platformRetry" type="button">إعادة المحاولة</button>
        <button id="platformSwitch" class="muted" type="button">تسجيل الخروج وتبديل الحساب</button>
      </section>`);
      root.querySelector('#platformRetry')?.addEventListener('click', load);
      root.querySelector('#platformSwitch')?.addEventListener('click', async () => {
        try { await signOut(client); user = null; applications = []; login(); }
        catch (signOutError) { message(signOutError.message); }
      });
    }
  }
  if (!client) {
    frame('<section class="platform-denied"><h1>المنصة غير مهيأة بعد</h1><p>إعداد اتصال المنصة غير متوفر في نسخة الموقع الحالية.</p></section>');
    return;
  }
  await load();
}
