import './dashboard.css';
import { diffOrderUpdates } from './order-notifications.js';
import { currencyFractionDigits, toMinorUnits, fromMinorUnits, formatMenuPrice } from './money.js';
import { uploadRestaurantAsset } from './storage-service.js';
import { signUpWithEmail, resendSignupConfirmation, signInWithEmail, requestPasswordReset, updatePassword, signOut, getCurrentUser } from './auth-service.js';
import { RESTAURANT_TEMPLATES, createRestaurant, getMyRestaurantApplication, submitRestaurantApplication, listMyRestaurants, updateRestaurant, listMenu, saveMenuCategory, deleteMenuCategory, saveMenuItem, setRestaurantPublished, listRestaurantOrders, editRestaurantOrderItems, updateRestaurantOrderStatus, deleteRestaurantOrder, getRestaurantDomain, registerRestaurantDomain, verifyRestaurantDomain, getMyRestaurantRole, listRestaurantStaff, updateRestaurantStaffRole, removeRestaurantStaff, createRestaurantStaffInvitation, listRestaurantStaffInvitations, revokeRestaurantStaffInvitation, acceptRestaurantStaffInvitation, deleteMenuItem } from './restaurant-service.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = formatMenuPrice;
const currencyDigits = currencyFractionDigits;
const suggestedMealTypes = ['أكلات شرقية','أكلات غربية','مندي ومظبي','مشويات','مقبلات','وجبات سريعة','برغر','بيتزا','شاورما','معجنات وفطائر','سلطات','شوربات','حلويات','كيك','عصائر طبيعية','مشروبات باردة','قهوة وبارستا','مشروبات ساخنة','وجبات أطفال'];
const categoryNameKey = name => String(name || '').normalize('NFKC').replace(/[\u0640\u064B-\u065F\u0670]/g,'').replace(/\s+/g,' ').trim().toLocaleLowerCase();
const findDuplicateCategory = (categories, name, excludeId = '') => categories.find(category=>category.id!==excludeId && categoryNameKey(category.name)===categoryNameKey(name));
const categoryOptions = (categories, selectedId = '', excludeId = '') => `${categories.filter(category=>category.id!==excludeId).map(category=>`<option value="${category.id}" ${category.id===selectedId?'selected':''}>${esc(category.name)}</option>`).join('')}<optgroup label="أنواع إضافية">${suggestedMealTypes.filter(name=>!categories.some(category=>categoryNameKey(category.name)===categoryNameKey(name))).map(name=>`<option value="__new_category__:${esc(name)}">${esc(name)}</option>`).join('')}</optgroup>`;
const subscriptionLabel = status => ({trialing:'تجريبي',active:'فعّال',past_due:'متأخر',cancelled:'ملغي',expired:'منتهي'})[status] || 'غير مفعّل';

export async function mountDashboard(client, root) {
  root.innerHTML = '<main class="dash-shell" dir="rtl"><p class="dash-loading">جاري تجهيز لوحة التحكم…</p></main>';
  if (!client) {
    root.innerHTML = '<main class="dash-shell" dir="rtl"><a class="dash-back" href="/">← العودة للموقع</a><section class="dash-empty"><span class="dash-mark">A.</span><h1>لوحة أمير للمطاعم</h1><p>حتى نفعّل الحسابات ومواقع المطاعم، نحتاج ربط مشروع Supabase مستقل وإضافة إعداداته.</p><small>لم يتم إرسال أو حفظ أي بيانات حساب حالياً.</small><a class="dash-primary" href="/">العودة إلى الصفحة الرئيسية</a></section></main>';
    return;
  }

  let user = null;
  let restaurants = [];
  let restaurantApplication = null;
  let applicationWorkspaceOpen = false;
  let activeRestaurant = null;
  let activeRole = null;
  let menu = { categories: [], items: [] };
  let orders = [];
  let staff = [];
  let staffInvitations = [];
  let staffInviteLink = '';
  let pendingStaffInviteToken = new URLSearchParams(location.search).get('staff_invite');
  // Remove the single-use invitation secret from the address bar immediately.
  // Keep it in memory so sign-in/email-confirmation can still complete acceptance.
  if (pendingStaffInviteToken) {
    const cleanUrl = new URL(location.href);
    cleanUrl.searchParams.delete('staff_invite');
    history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
  }
  let subscriptionStatus = null;
  let subscriptionNotifications = [];
  let restaurantDomain = null;
  const initialParams = new URLSearchParams(location.search);
  let authMode = initialParams.get('signup') === '1' ? 'signup' : 'signin';
  let onboardingRequested = initialParams.get('onboarding') === '1';
  let passwordRecoveryRequested = initialParams.get('recovery') === '1';
  let statusTimer = null;
  let ordersPollTimer = null;
  let ordersPollInFlight = false;
  let orderAlertTimer = null;
  let orderAlertInFlight = false;
  let orderAlertPendingRestaurantId = null;
  let orderAlertGeneration = 0;
  let orderAlertsOffline = false;
  let ordersRefreshSequence = 0;
  let orderSnapshotRestaurantId = null;
  let orderStatusSnapshot = new Map();
  let restaurantSelectionGeneration = 0;
  let editorViewGeneration = 0;
  const stopOrdersPolling = () => { if (ordersPollTimer !== null) window.clearInterval(ordersPollTimer); ordersPollTimer = null; ordersRefreshSequence += 1; };
  const status = (message, { duration = 4200 } = {}) => {
    const el = root.querySelector('#dashStatus');
    if (!el) return;
    if (statusTimer) clearTimeout(statusTimer);
    el.textContent = message || '';
    el.classList.toggle('is-error', /تعذر|فشل|خطأ|غير مسموح|لا يمكن/.test(message || ''));
    el.classList.toggle('is-visible', Boolean(message));
    if (message && duration > 0) {
      statusTimer = setTimeout(() => {
        const current = root.querySelector('#dashStatus');
        if (current === el) {
          current.textContent = '';
          current.classList.remove('is-visible', 'is-error');
        }
      }, duration);
    }
  };
  const shell = content => { root.innerHTML = `<main class="dash-shell" dir="rtl"><header class="dash-top"><a class="dash-brand" href="/">A<span>.</span> <small>AMEER RESTAURANTS</small></a><div><a class="dash-back" href="/">الموقع الرئيسي</a>${user ? '<button id="dashLogout" class="dash-quiet">تسجيل الخروج</button>' : ''}</div></header><div id="dashStatus" class="dash-status" role="status"></div>${content}</main>`; root.querySelector('#dashLogout')?.addEventListener('click', async()=>{try{await signOut(client);user=null;await render();}catch(e){status(e.message);}}); };
  const authView = () => {
    shell(`<section class="dash-auth"><div class="dash-kicker">YOUR RESTAURANT WORKSPACE</div><h1>${authMode==='signup'?'أنشئ حسابك':'أهلاً بعودتك'}</h1><p>${authMode==='signup'?'أنشئ حساباً آمناً، وبعد الدخول أنشئ موقع مطعمك مباشرة وابدأ تجربتك المجانية لمدة 7 أيام.':'سجّل الدخول لإدارة موقع مطعمك وقائمة الطعام.'}</p><form id="dashAuthForm">${authMode==='signup'?'<label>الاسم الكامل<input name="full_name" type="text" autocomplete="name" required minlength="2" maxlength="120" placeholder="اسم صاحب المطعم"></label><label>رقم الهاتف<input name="phone" type="tel" inputmode="tel" autocomplete="tel" required minlength="5" maxlength="30" placeholder="+9647XXXXXXXXX"></label>':''}<label>البريد الإلكتروني<input name="email" type="email" autocomplete="email" required placeholder="name@example.com"></label><label>كلمة المرور<input name="password" type="password" minlength="8" autocomplete="${authMode==='signup'?'new-password':'current-password'}" required placeholder="8 أحرف على الأقل"></label><button class="dash-primary" type="submit">${authMode==='signup'?'إنشاء الحساب':'تسجيل الدخول'}</button></form><button id="dashReset" class="dash-link">نسيت كلمة المرور؟</button><p class="dash-switch">${authMode==='signup'?'لديك حساب؟':'ليس لديك حساب؟'} <button id="dashSwitch">${authMode==='signup'?'تسجيل الدخول':'إنشاء حساب'}</button></p><small>إذا كان تأكيد البريد مفعّلاً، سيطلب منك تأكيد بريدك قبل الدخول.</small></section>`);
    root.querySelector('#dashAuthForm').addEventListener('submit',async e=>{
      e.preventDefault();
      const form=e.currentTarget;
      const submit=form.querySelector('button[type="submit"]');
      if(submit.disabled)return;
      submit.disabled=true;
      const originalLabel=submit.textContent;
      submit.textContent='جارٍ تنفيذ العملية…';
      const data=Object.fromEntries(new FormData(form));
      try{
        if(authMode==='signup'){
          const redirectPath=pendingStaffInviteToken?'/dashboard?staff_invite='+encodeURIComponent(pendingStaffInviteToken):'/dashboard?onboarding=1';
          const signup=await signUpWithEmail(client,{...data,fullName:data.full_name,phone:data.phone,redirectTo:location.origin+redirectPath});
          if(signup.session){
            onboardingRequested=!pendingStaffInviteToken;
            await render();
          }else{
            status('تم إرسال رابط تأكيد الحساب إلى بريدك. بعد تأكيد الحساب تگدر تنشئ موقع مطعمك مباشرة.');
            const statusArea=root.querySelector('#dashStatus');
            if(statusArea){
              const resend=document.createElement('button');
              resend.type='button';
              resend.className='dash-quiet';
              resend.textContent='إعادة إرسال رابط التأكيد';
              resend.addEventListener('click',async()=>{
                resend.disabled=true;
                try{
                  await resendSignupConfirmation(client,{email:data.email,redirectTo:location.origin+'/dashboard?onboarding=1'});
                  status('تم إرسال رابط تأكيد جديد. استخدم أحدث رسالة وصلتك فقط.');
                }catch(error){status(error.message);resend.disabled=false;}
              });
              statusArea.append(' ',resend);
            }
            submit.disabled=false;
            submit.textContent=originalLabel;
          }
        }else{
          await signInWithEmail(client,data);
          await render();
        }
      }catch(err){
        status(err.message);
        submit.disabled=false;
        submit.textContent=originalLabel;
      }
    });
    root.querySelector('#dashSwitch').addEventListener('click',()=>{authMode=authMode==='signup'?'signin':'signup';authView();});
    root.querySelector('#dashReset').addEventListener('click',async()=>{const email=root.querySelector('[name=email]').value;try{await requestPasswordReset(client,{email,redirectTo:location.origin+'/dashboard?recovery=1'});status('إذا كان البريد مسجلاً، ستصلك رسالة استعادة كلمة المرور.');}catch(err){status(err.message);}});
  };
  const passwordRecoveryView = () => {
    shell(`<section class="dash-auth"><div class="dash-kicker">ACCOUNT SECURITY</div><h1>تعيين كلمة مرور جديدة</h1><p>أدخل كلمة مرور جديدة لحسابك. بعد الحفظ ستعود إلى لوحة المطعم.</p><form id="dashRecoveryForm"><label>كلمة المرور الجديدة<input name="password" type="password" minlength="8" autocomplete="new-password" required placeholder="8 أحرف على الأقل"></label><label>تأكيد كلمة المرور<input name="confirm_password" type="password" minlength="8" autocomplete="new-password" required placeholder="أعد كتابة كلمة المرور"></label><button class="dash-primary" type="submit">حفظ كلمة المرور</button></form></section>`);
    root.querySelector('#dashRecoveryForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const form = Object.fromEntries(new FormData(event.currentTarget));
      if (form.password !== form.confirm_password) { status('كلمتا المرور غير متطابقتين.'); return; }
      const submit = event.currentTarget.querySelector('button[type="submit"]');
      if (submit) submit.disabled = true;
      try {
        await updatePassword(client, form.password);
        passwordRecoveryRequested = false;
        const cleanUrl = new URL(location.href);
        cleanUrl.searchParams.delete('recovery');
        history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
        await render();
        status('تم تحديث كلمة المرور بنجاح.');
      } catch (error) {
        status(error.message);
        if (submit) submit.disabled = false;
      }
    });
  };
  const workspace = () => {
    stopOrdersPolling();
    stopOrderAlerts();
    const cards=restaurants.map(r=>`<button class="dash-restaurant ${activeRestaurant?.id===r.id?'selected':''}" data-restaurant="${r.id}"><span><b>${esc(r.name)}</b><small>/r/${esc(r.slug)}</small></span><em>${r.status==='published'?'منشور':'مسودة'}</em></button>`).join('');
    shell(`<section class="dash-heading"><div><div class="dash-kicker">RESTAURANT CONTROL CENTER</div><h1>مساحة مطاعمك</h1><p>أنشئ موقعك، جهّز قائمة الطعام، وتحكم بهويتك.</p></div><span class="dash-user">${esc(user.email)}</span></section><div class="dash-layout"><aside class="dash-sidebar"><h3>مطاعمي</h3>${cards||'<p class="dash-muted">ما عندك مطاعم مضافة بعد.</p>'}<button id="dashNew" class="dash-primary dash-full">+ إنشاء موقع مطعم</button></aside><section class="dash-work">${applicationWorkspaceOpen||!activeRestaurant?applicationView():restaurantEditor()}</section></div>`);
    root.querySelectorAll('[data-restaurant]').forEach(b=>b.addEventListener('click',()=>selectRestaurant(b.dataset.restaurant)));
    root.querySelector('#dashNew')?.addEventListener('click',createForm);
    root.querySelector('#dashCreateFirst')?.addEventListener('click',createForm);
    root.querySelector('#dashCreateApproved')?.addEventListener('click',createForm);
    root.querySelector('#dashRequestNew')?.addEventListener('click',()=>{applicationWorkspaceOpen=true;workspace();});
    root.querySelector('#dashBackToRestaurants')?.addEventListener('click',()=>{applicationWorkspaceOpen=false;if(restaurants[0])selectRestaurant(restaurants[0].id);else workspace();});
    root.querySelector('#dashRefreshApplication')?.addEventListener('click',async event=>{const button=event.currentTarget;button.disabled=true;try{restaurantApplication=await getMyRestaurantApplication(client);workspace();status('تم تحديث حالة طلبك.');}catch(error){status(error.message);button.disabled=false;}});
    bindApplicationForm();
    if(activeRestaurant && !applicationWorkspaceOpen) { bindEditor(); startOrderAlerts(); }
  };
  function applicationView(){
    return `<section class="dash-application"><div class="dash-kicker">START YOUR RESTAURANT</div><h2>أنشئ موقع مطعمك الآن</h2><p>سجّل بيانات مطعمك وأنشئ موقعك مباشرة. تبدأ تجربتك المجانية لمدة 7 أيام تلقائياً، ويبقى الموقع مسودة إلى أن تجهزه وتنشره بنفسك.</p><button id="dashCreateFirst" class="dash-primary">إنشاء موقع المطعم</button></section>`;
  }
  function bindApplicationForm(){
    const form=root.querySelector('#dashApplicationForm');
    if(!form)return;
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      const button=form.querySelector('button[type="submit"]');
      if(button.disabled)return;
      button.disabled=true;button.textContent='جارٍ إرسال طلبك…';
      try{
        const values=Object.fromEntries(new FormData(form));
        await submitRestaurantApplication(client,values);
        restaurantApplication=await getMyRestaurantApplication(client);
        workspace();
        status('تم إرسال طلبك بنجاح. إنشاء الموقع سيتاح بعد موافقة الإدارة.');
      }catch(error){status(error.message);button.disabled=false;button.textContent='إرسال طلب المراجعة';}
    });
  }
  const restaurantEditor = () => { const canManage = ['owner','manager'].includes(activeRole); const isOwner = activeRole === 'owner'; return `<div class="dash-panel-head"><div><div class="dash-kicker">YOUR WEBSITE</div><h2>${esc(activeRestaurant.name)}</h2><a target="_blank" rel="noopener" href="/r/${encodeURIComponent(activeRestaurant.slug)}?preview=1">معاينة الموقع ↗</a><p class="dash-subscription-status">${subscriptionStatus ? `الاشتراك: ${subscriptionLabel(subscriptionStatus.subscription_status)} · ${subscriptionStatus.plan_name ? esc(subscriptionStatus.plan_name) : 'لا توجد خطة' }${subscriptionStatus.current_period_end ? ' · ينتهي '+new Date(subscriptionStatus.current_period_end).toLocaleDateString('ar-IQ') : ''}${subscriptionStatus.cancel_at_period_end ? ' · الإلغاء مجدول بنهاية الفترة' : ''}` : 'حالة الاشتراك: لا توجد بيانات اشتراك حالياً.'}</p> <section class="dash-notifications"><h3>تنبيهات الاشتراك</h3>${subscriptionNotifications.length ? subscriptionNotifications.map(n=>`<article class="dash-notification ${n.read_at?'is-read':''}"><div><strong>${esc(n.title)}</strong><p>${esc(n.message)}</p><small>موعد الانتهاء: ${new Date(n.period_end).toLocaleDateString('ar-IQ')}</small></div>${n.read_at?'':`<button type="button" data-notification-read="${n.id}">تمت القراءة</button>`}</article>`).join('') : '<p class="dash-muted">لا توجد تنبيهات حالياً.</p>'}</section><small class="dash-role-label">صلاحيتك: ${isOwner?'صاحب المطعم':activeRole==='manager'?'مدير':'محرر القائمة'}</small></div>${canManage ? `<button id="dashPublish" class="dash-primary">${activeRestaurant.status==='published'?'إلغاء النشر':'نشر الموقع'}</button>` : ''}</div><div class="dash-tabs">${canManage ? '<button class="active" data-tab="profile">هوية المطعم</button>' : ''}<button class="${canManage?'':'active'}" data-tab="menu">قائمة الطعام</button>${canManage ? `<button data-tab="orders">الطلبات${orders.filter(order=>order.status==='new').length ? `<span class="dash-order-alert-badge" data-order-alert-badge>${orders.filter(order=>order.status==='new').length}</span>` : ''}</button>` : ''}${isOwner ? '<button data-tab="staff">الموظفون</button><button data-tab="domain">الدومين الخاص</button>' : ''}</div><div id="dashEditorContent">${canManage?profileForm():menuView()}</div>`; };
  const staffView = () => `<section class="dash-staff"><h3>إدارة الموظفين</h3><p>يمكنك تغيير دور المدير والمحرر أو إزالة وصوله. رابط الدعوة صالح لمدة 7 أيام، ويُقبل فقط من الحساب الذي يطابق البريد المدعو.</p>
    <form id="staffInviteForm" class="dash-staff-invite"><label>بريد الموظف<input name="email" type="email" required maxlength="254" placeholder="employee@example.com"></label><label>الصلاحية<select name="role"><option value="editor">محرر القائمة</option><option value="manager">مدير</option></select></label><button type="submit" class="dash-primary">إنشاء رابط دعوة</button></form>
    ${staffInviteLink ? `<div class="dash-invite-link"><label>رابط الدعوة — انسخه وأرسله للموظف<input id="staffInviteLink" readonly value="${esc(staffInviteLink)}"></label><button type="button" class="dash-quiet" id="copyStaffInvite">نسخ الرابط</button></div>` : ''}
    <h4>الموظفون الحاليون</h4>${staff.map(member=>`<article class="dash-staff-row" data-staff-row><div class="dash-staff-identity"><b>${esc(member.email || member.user_id)}</b><small>${member.role==='owner'?'صاحب المطعم':member.role==='manager'?'مدير':'محرر القائمة'} · انضم ${new Date(member.joined_at).toLocaleDateString('ar-IQ')}</small></div>${member.role==='owner'?'<span class="dash-role-label">المالك الأصلي</span>':`<select data-staff-role><option value="manager" ${member.role==='manager'?'selected':''}>مدير</option><option value="editor" ${member.role==='editor'?'selected':''}>محرر القائمة</option></select><button type="button" class="dash-quiet" data-staff-save="${esc(member.user_id)}">حفظ الدور</button><button type="button" class="dash-danger" data-staff-remove="${esc(member.user_id)}">إزالة</button>`}</article>`).join('')||'<p class="dash-muted">لا يوجد موظفون مسجلون لهذا المطعم.</p>'}
    <h4>روابط الدعوة غير المستخدمة</h4>${staffInvitations.map(inv=>`<article class="dash-staff-row"><div class="dash-staff-identity"><b>${esc(inv.invited_email)}</b><small>${inv.invited_role==='manager'?'مدير':'محرر القائمة'} · تنتهي ${new Date(inv.expires_at).toLocaleDateString('ar-IQ')} ${new Date(inv.expires_at)<=new Date()?'· منتهية':''}</small></div><button type="button" class="dash-danger" data-invite-revoke="${esc(inv.invitation_id)}">إلغاء الدعوة</button></article>`).join('')||'<p class="dash-muted">لا توجد دعوات معلقة.</p>'}
  </section>`;
  async function openStaffTab(viewGeneration, restaurantId) {
    const target = root.querySelector('#dashEditorContent');
    if (!target) return;
    target.innerHTML = '<p class="dash-muted">جاري تحميل الموظفين…</p>';
    try {
      const [nextStaff, nextInvitations] = await Promise.all([listRestaurantStaff(client, restaurantId), listRestaurantStaffInvitations(client, restaurantId)]);
      if (viewGeneration !== editorViewGeneration || activeRestaurant?.id !== restaurantId || !root.querySelector('[data-tab="staff"].active')) return;
      staff = nextStaff;
      staffInvitations = nextInvitations;
      target.innerHTML = staffView();
      bindStaffControls();
    } catch (error) {
      if (viewGeneration === editorViewGeneration && activeRestaurant?.id === restaurantId && root.querySelector('[data-tab="staff"].active')) target.innerHTML = '<p class="dash-muted">تعذر تحميل الموظفين: ' + esc(error.message) + '</p>';
    }
  }
  function bindStaffControls() {
    root.querySelector('#staffInviteForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const button = form.querySelector('button[type="submit"]');
      if (button.disabled) return;
      const values = Object.fromEntries(new FormData(form));
      button.disabled = true;
      try {
        const invitation = await createRestaurantStaffInvitation(client, activeRestaurant.id, values.email, values.role);
        staffInviteLink = location.origin + '/dashboard?staff_invite=' + encodeURIComponent(invitation.invite_token);
        staffInvitations = await listRestaurantStaffInvitations(client, activeRestaurant.id);
        root.querySelector('#dashEditorContent').innerHTML = staffView();
        bindStaffControls();
        status('تم إنشاء الدعوة. انسخ الرابط وأرسله إلى البريد المدعو؛ لا ترسل الرابط إلى شخص آخر.');
      } catch (error) { status(error.message); button.disabled = false; }
    });
    root.querySelector('#copyStaffInvite')?.addEventListener('click', async () => {
      const field = root.querySelector('#staffInviteLink');
      try {
        if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(staffInviteLink);
        else { field?.focus(); field?.select(); }
        status('إذا لم يُنسخ الرابط تلقائياً، حدده وانسخه يدوياً.');
      } catch { field?.focus(); field?.select(); status('حدد الرابط وانسخه يدوياً.'); }
    });
    root.querySelectorAll('[data-invite-revoke]').forEach(button => button.addEventListener('click', async () => {
      if (!confirm('هل تريد إلغاء رابط الدعوة؟')) return;
      button.disabled = true;
      try {
        await revokeRestaurantStaffInvitation(client, activeRestaurant.id, button.dataset.inviteRevoke);
        staffInvitations = await listRestaurantStaffInvitations(client, activeRestaurant.id);
        root.querySelector('#dashEditorContent').innerHTML = staffView();
        bindStaffControls();
        status('تم إلغاء رابط الدعوة.');
      } catch (error) { status(error.message); button.disabled = false; }
    }));
    root.querySelectorAll('[data-staff-save]').forEach(button => button.addEventListener('click', async () => {
      const row = button.closest('[data-staff-row]');
      const role = row?.querySelector('[data-staff-role]')?.value;
      button.disabled = true;
      try {
        await updateRestaurantStaffRole(client, activeRestaurant.id, button.dataset.staffSave, role);
        staff = await listRestaurantStaff(client, activeRestaurant.id);
        root.querySelector('#dashEditorContent').innerHTML = staffView();
        bindStaffControls();
        status('تم تحديث صلاحية الموظف.');
      } catch (error) { status(error.message); button.disabled = false; }
    }));
    root.querySelectorAll('[data-staff-remove]').forEach(button => button.addEventListener('click', async () => {
      if (!confirm('هل تريد إزالة هذا الموظف من المطعم؟')) return;
      button.disabled = true;
      try {
        await removeRestaurantStaff(client, activeRestaurant.id, button.dataset.staffRemove);
        staff = await listRestaurantStaff(client, activeRestaurant.id);
        root.querySelector('#dashEditorContent').innerHTML = staffView();
        bindStaffControls();
        status('تمت إزالة وصول الموظف.');
      } catch (error) { status(error.message); button.disabled = false; }
    }));
  }
  const domainView = () => {
    if (!subscriptionStatus?.custom_domain_enabled) return '<section class="dash-domain"><h3>الدومين الخاص</h3><p>هذه الميزة غير متاحة ضمن خطة المطعم الحالية. تحتاج إلى خطة فعّالة تتضمن الدومين المخصص.</p></section>';
    if (!restaurantDomain) return `<section class="dash-domain"><h3>ربط دومين مطعمك</h3><p>اكتب الدومين الذي تملكه، مثل <b>menu.example.com</b>، بدون https أو مسار.</p><form id="dashDomainForm"><label>اسم الدومين<input name="hostname" required maxlength="253" placeholder="menu.example.com"></label><button class="dash-primary" type="submit">تسجيل الدومين</button></form><small>يجب أن يكون لديك تحكم بإعدادات DNS للدومين.</small></section>`;
    const verified = restaurantDomain.status === 'verified';
    return `<section class="dash-domain"><h3>دومين المطعم</h3><p><b>${esc(restaurantDomain.hostname)}</b> · ${verified ? 'تم التحقق من الملكية' : 'بانتظار التحقق'}</p>
      ${verified ? '<p class="dash-domain-note">تم إثبات ملكية الدومين. ربط الاستضافة وإصدار شهادة HTTPS لم يُفعّلا بعد، لذلك يبقى رابط المطعم الحالي هو الرابط العامل.</p>' : `<p>أضف سجل TXT التالي في إعدادات DNS لدى مزود الدومين:</p><dl><dt>النوع</dt><dd>TXT</dd><dt>الاسم / Host</dt><dd><code>${esc('_ameer-verify.' + restaurantDomain.hostname)}</code></dd><dt>القيمة</dt><dd><code>${esc(restaurantDomain.verification_token)}</code></dd></dl><button id="dashVerifyDomain" class="dash-primary" type="button">تحقق من سجل DNS</button><small>قد يحتاج انتشار سجل DNS بعض الوقت. يمكنك إعادة المحاولة.</small>`}
      <form id="dashDomainReplace"><label>تغيير الدومين<input name="hostname" required maxlength="253" placeholder="new.example.com"></label><button class="dash-primary" type="submit">تغيير الدومين وإعادة التحقق</button></form>
    </section>`;
  };
  async function openDomainTab(viewGeneration, restaurantId) {
    const target = root.querySelector('#dashEditorContent');
    if (!target) return;
    target.innerHTML = '<p class="dash-muted">جاري تحميل بيانات الدومين…</p>';
    try {
      const nextDomain = await getRestaurantDomain(client, restaurantId);
      if (viewGeneration !== editorViewGeneration || activeRestaurant?.id !== restaurantId || !root.querySelector('[data-tab="domain"].active')) return;
      restaurantDomain = nextDomain;
      target.innerHTML = domainView();
      bindDomainControls();
    } catch (error) {
      if (viewGeneration === editorViewGeneration && activeRestaurant?.id === restaurantId && root.querySelector('[data-tab="domain"].active')) target.innerHTML = '<p class="dash-muted">تعذر تحميل الدومين: ' + esc(error.message) + '</p>';
    }
  }
  function bindDomainControls() {
    root.querySelectorAll('#dashDomainForm, #dashDomainReplace').forEach(formNode => formNode.addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const button = form.querySelector('button[type="submit"]');
      if (button.disabled) return;
      button.disabled = true;
      try {
        await registerRestaurantDomain(client, activeRestaurant.id, new FormData(form).get('hostname'));
        restaurantDomain = await getRestaurantDomain(client, activeRestaurant.id);
        status('تم تسجيل الدومين. أضف سجل TXT الظاهر أدناه حتى نتحقق من الملكية.');
        root.querySelector('#dashEditorContent').innerHTML = domainView();
        bindDomainControls();
      } catch (error) { status(error.message); button.disabled = false; }
    }));
    root.querySelector('#dashVerifyDomain')?.addEventListener('click', async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        await verifyRestaurantDomain(client, activeRestaurant.id);
        restaurantDomain = await getRestaurantDomain(client, activeRestaurant.id);
        status('تم التحقق من ملكية الدومين. تفعيل الاستضافة يحتاج إعداد مزود الاستضافة.');
        root.querySelector('#dashEditorContent').innerHTML = domainView();
        bindDomainControls();
      } catch (error) { status(error.message); button.disabled = false; }
    });
  }
  const profileForm = () => `<form id="dashProfile" class="dash-form-grid"><label>اسم المطعم<input name="name" required maxlength="100" value="${esc(activeRestaurant.name)}"></label><label>الرابط المختصر<input name="slug" value="${esc(activeRestaurant.slug)}" disabled><small>تغيير الرابط يحتاج إجراء مخصصاً لتجنب كسر الروابط.</small></label><label>وصف المطعم<textarea name="description" maxlength="1000">${esc(activeRestaurant.description)}</textarea></label><fieldset class="dash-template-picker"><legend>اختر تصميم موقع مطعمك</legend><p class="dash-template-intro">اختَر أحد التصاميم الثمانية. يتغير القالب المختار مباشرة، وتقدر تشاهد الموقع كاملاً قبل نشره.</p><div class="dash-template-grid">${RESTAURANT_TEMPLATES.map(template=>`<label class="dash-template-option"><input type="radio" name="template" value="${template.id}" ${(activeRestaurant.template||'signature')===template.id?'checked':''}><span class="dash-template-preview theme-preview-${template.id}"><i></i><i></i><i></i></span><b>${template.name}</b><small>${template.description}</small></label>`).join('')}</div><a id="dashTemplatePreview" class="dash-template-preview-link" target="_blank" rel="noopener" href="/r/${encodeURIComponent(activeRestaurant.slug)}?preview=1&amp;template=${encodeURIComponent(activeRestaurant.template||'signature')}">معاينة التصميم المختار ↗</a><small>يُحفظ اختيار القالب فوراً. تبديله لا يغيّر بيانات المطعم أو الوجبات أو الطلبات، ولا ينشر الموقع.</small></fieldset><label>رفع شعار المطعم<input name="logo_file" type="file" accept="image/jpeg,image/png,image/webp"><small>JPG أو PNG أو WebP · حتى 5MB</small></label><label>رفع صورة الغلاف<input name="cover_file" type="file" accept="image/jpeg,image/png,image/webp"><small>JPG أو PNG أو WebP · حتى 5MB</small></label><label>رقم الهاتف<input name="phone" type="tel" inputmode="tel" maxlength="30" value="${esc(activeRestaurant.phone)}"><small>5 إلى 20 رقماً، مع السماح بمفتاح الدولة.</small></label><label>واتساب مع مفتاح الدولة<input name="whatsapp" type="tel" inputmode="tel" maxlength="30" placeholder="+9647XXXXXXXXX" value="${esc(activeRestaurant.whatsapp)}"><small>8 إلى 15 رقماً؛ هذا الرقم يستلم طلبات الزبائن عبر واتساب.</small></label><label>العنوان<input name="address" maxlength="250" value="${esc(activeRestaurant.address)}"></label><label>العملة<select name="currency">${['IQD','USD','SAR','AED','KWD','EUR'].map(t=>`<option ${activeRestaurant.currency===t?'selected':''}>${t}</option>`).join('')}</select></label><label>اللون الرئيسي<input name="brand_primary" type="color" value="${esc(activeRestaurant.brand_primary)}"></label><label>اللون الثانوي<input name="brand_accent" type="color" value="${esc(activeRestaurant.brand_accent)}"></label><button class="dash-primary" type="submit">حفظ التعديلات</button></form>`;
  const menuView = () => `<div class="dash-menu-tools"><form id="dashCategoryForm"><h3>إضافة صنف للوجبات</h3><input name="name" required maxlength="80" placeholder="مثلاً: المأكولات البحرية"><textarea name="description" maxlength="500" placeholder="وصف الصنف (اختياري)"></textarea><button class="dash-primary">إضافة الصنف</button><small>يمكنك إضافة صنف خاص بك، أو اختياره مباشرة من قائمة نوع الوجبة.</small></form><form id="dashItemForm"><h3>إضافة وجبة</h3><input name="name" required placeholder="اسم الوجبة"><label class="dash-item-category">نوع الوجبة<select name="category_id" required><option value="">اختر نوع الوجبة</option>${categoryOptions(menu.categories)}</select></label><textarea name="description" placeholder="وصف الوجبة"></textarea><input name="price" type="number" min="0" step="${10 ** -currencyDigits(activeRestaurant.currency)}" inputmode="decimal" required placeholder="السعر"><label class="dash-menu-upload">صورة الوجبة (اختياري)<input name="image_file" type="file" accept="image/jpeg,image/png,image/webp"><small>JPG أو PNG أو WebP · حتى 5MB</small></label><input name="image_url" type="url" pattern="https://.*" placeholder="أو رابط صورة HTTPS (اختياري)" title="استخدم رابط صورة يبدأ بـ HTTPS"><button class="dash-primary" type="submit">إضافة الوجبة</button></form></div><div class="dash-menu-list"><h3>الأقسام والوجبات</h3>${menu.categories.map(category=>`<section class="dash-category-card"><div class="dash-category-card-head"><div><h4>${esc(category.name)}</h4><small>${menu.items.filter(item=>item.category_id===category.id).length} وجبة</small></div><span class="dash-category-state ${category.is_visible?'is-visible':'is-hidden'}">${category.is_visible?'ظاهر للزبائن':'مخفي'}</span></div><form class="dash-category-edit" data-category-form="${category.id}"><div class="dash-category-title"><h4>إعدادات القسم</h4><small>${category.is_visible?'ظاهر في موقع الزبائن':'مخفي عن موقع الزبائن'}</small></div><input name="name" required maxlength="80" value="${esc(category.name)}" aria-label="اسم القسم"><input name="sort_order" type="number" step="1" value="${Number(category.sort_order)||0}" aria-label="ترتيب القسم"><textarea name="description" maxlength="500" aria-label="وصف القسم">${esc(category.description||'')}</textarea><label class="dash-category-visible"><input name="is_visible" type="checkbox" ${category.is_visible?'checked':''}> إظهار القسم للزبائن</label><div class="dash-category-actions"><button class="dash-primary" type="submit">حفظ تعديل القسم</button>${menu.items.some(item=>item.category_id===category.id)?`<label class="dash-category-move">انقل وجبات هذا القسم إلى<select data-category-move="${category.id}" required><option value="">اختر القسم البديل</option>${categoryOptions(menu.categories,'',category.id)}</select></label>`:''}</div></form><div class="dash-category-delete-row"><button class="dash-danger" type="button" data-category-delete="${category.id}" ${menu.items.some(item=>item.category_id===category.id)&&menu.categories.length<2?'disabled title="أضف قسماً آخر لنقل الوجبات إليه أولاً"':''}>حذف القسم</button></div>${menu.items.filter(item=>item.category_id===category.id).map(item=>{const digits=currencyDigits(item.currency);const price=(fromMinorUnits(item.price_minor,item.currency)).toFixed(digits);return `<article class="dash-menu-item"><form class="dash-menu-edit" data-item-form="${item.id}"><input name="name" required maxlength="100" value="${esc(item.name)}" aria-label="اسم الوجبة"><textarea name="description" maxlength="1000" aria-label="وصف الوجبة">${esc(item.description)}</textarea><select name="category_id">${categoryOptions(menu.categories,item.category_id)}</select><input name="price" type="number" min="0" step="${digits?1/(10**digits):1}" required value="${price}" aria-label="السعر"><select name="status"><option value="available" ${item.status==='available'?'selected':''}>متاحة</option><option value="sold_out" ${item.status==='sold_out'?'selected':''}>نفدت</option><option value="coming_soon" ${item.status==='coming_soon'?'selected':''}>يتوفر قريباً</option><option value="hidden" ${item.status==='hidden'?'selected':''}>مخفية</option></select><div class="dash-menu-actions"><button class="dash-primary" type="submit">حفظ التعديلات</button><button class="dash-danger" type="button" data-item-delete="${item.id}">حذف الوجبة</button></div></form><div class="dash-menu-image"><strong>${money(item.price_minor,item.currency)}</strong>${item.image_path?'<small class="dash-image-current">الصورة الحالية محفوظة</small>':'<small class="dash-image-current">لا توجد صورة مرفوعة</small>'}<label>تغيير صورة الصنف<input type="file" accept="image/jpeg,image/png,image/webp" data-item-image="${item.id}"></label><small>JPG أو PNG أو WebP · حتى 5MB</small></div></article>`}).join('')||'<small>لا توجد وجبات بهذا القسم.</small>'}</section>`).join('')||'<p>أضف أول قسم لقائمة الطعام.</p>'}</div>`;
  const orderWhatsappUrl = (order, cancelled = false) => {
    const phone = String(order.customer_phone || '').replace(/[^0-9]/g, '');
    const lines = (order.order_items || []).map(item => `• ${item.item_name_snapshot} × ${item.quantity} = ${money(item.line_total_minor, order.currency)}`).join('\\n');
    const message = cancelled
      ? `مرحباً ${order.customer_name}، نعتذر منك، تم إلغاء طلبك رقم ${order.id.slice(0,8)}. يرجى إنشاء طلب جديد بالتفاصيل الصحيحة. شكراً لك.`
      : `مرحباً ${order.customer_name}، تم تحديث طلبك رقم ${order.id.slice(0,8)}:\\n${lines}\\nالمجموع: ${money(order.total_minor,order.currency)}\\nإذا تريد أي تعديل إضافي راسلنا.`;
    return phone ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}` : '';
  };
  const ordersView = () => `<div class="dash-orders"><div class="dash-panel-head"><div><h3>طلبات المطعم</h3><small>طلبات جديدة: ${orders.filter(order=>order.status==='new').length} · إجمالي المعروض: ${orders.length}</small></div><button type="button" class="dash-quiet" id="dashRefreshOrders">تحديث الطلبات ↻</button></div>${orders.map(order=>`<article class="dash-order"><div class="dash-order-head"><b>طلب #${esc(order.id.slice(0,8))}</b><strong>${money(order.total_minor,order.currency)}</strong><small>${new Date(order.created_at).toLocaleString('ar-IQ')}</small></div><p>${esc(order.customer_name)} · ${esc(order.customer_phone)}</p><p>${esc(order.delivery_address||'بدون عنوان توصيل')}</p><p class="dash-order-payment">الدفع: نقداً عند الاستلام · غير مستلم</p><div class="dash-order-items">${(order.order_items||[]).map(item=>`<span>${esc(item.item_name_snapshot)} × ${item.quantity}</span>`).join('')}</div><label>حالة الطلب<select data-order-status="${order.id}" ${order.status==='completed'||order.status==='cancelled'?'disabled':''}>${[['new','جديد'],['confirmed','تم التأكيد'],['preparing','قيد التحضير'],['ready','جاهز'],['completed','مكتمل'],['cancelled','ملغي']].map(([value,label])=>`<option value="${value}" ${order.status===value?'selected':''}>${label}</option>`).join('')}</select></label>${['owner','manager'].includes(activeRole) ? `<button type="button" class="dash-danger dash-order-delete" data-order-delete="${order.id}">حذف الطلب بالكامل</button>` : ''}${['owner','manager'].includes(activeRole) && !['completed','cancelled'].includes(order.status) ? `<button type="button" class="dash-danger dash-order-cancel" data-order-cancel="${order.id}">إلغاء الطلب</button><button type="button" class="dash-quiet" data-order-edit-open="${order.id}">تعديل الأصناف / إضافة عصير</button><form class="dash-order-editor" data-order-edit-form="${order.id}" hidden><div class="dash-order-editor-rows">${(order.order_items||[]).map(item=>`<div class="dash-order-edit-row"><select name="menu_item_id" required>${menu.items.filter(menuItem=>menuItem.status!=='hidden').map(menuItem=>`<option value="${menuItem.id}" ${menuItem.id===item.menu_item_id?'selected':''}>${esc(menuItem.name)} — ${money(menuItem.price_minor,menuItem.currency)}${menuItem.status==='sold_out'?' (نفد)':''}</option>`).join('')}</select><input name="quantity" type="number" min="1" max="50" value="${item.quantity}" required aria-label="الكمية"><button type="button" class="dash-danger" data-order-line-remove>حذف</button></div>`).join('')}</div><button type="button" class="dash-quiet" data-order-line-add="${order.id}">+ إضافة صنف</button><div class="dash-order-editor-actions"><button type="submit" class="dash-primary">حفظ التعديل وحساب المجموع</button><button type="button" class="dash-quiet" data-order-edit-close="${order.id}">إغلاق</button></div><small>السعر والاسم يؤخذان من قائمة المطعم تلقائياً.</small></form>` : ''}${orderWhatsappUrl(order,order.status==='cancelled') ? `<a class="dash-order-whatsapp" href="${orderWhatsappUrl(order,order.status==='cancelled')}" target="_blank" rel="noopener">إبلاغ الزبون عبر واتساب</a>` : ''}</article>`).join('')||'<p class="dash-muted">لا توجد طلبات بعد.</p>'}</div>`;
  function bindEditor(){
    root.querySelectorAll('[data-notification-read]').forEach(button=>button.addEventListener('click',async()=>{button.disabled=true;try{const {error}=await client.from('subscription_notifications').update({read_at:new Date().toISOString()}).eq('id',button.dataset.notificationRead).eq('restaurant_id',activeRestaurant.id);if(error)throw error;await loadSubscriptionNotifications();workspace();status('تم تحديث التنبيه كمقروء.');}catch(error){button.disabled=false;status('تعذر تحديث التنبيه: '+error.message);}}));
    root.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', async () => {
      stopOrdersPolling();
      stopOrderAlerts();
      const viewGeneration = ++editorViewGeneration;
      const restaurantId = activeRestaurant?.id;
      root.querySelectorAll('[data-tab]').forEach(tab => tab.classList.toggle('active', tab === button));
      const isCurrent = () => viewGeneration === editorViewGeneration &&
        activeRestaurant?.id === restaurantId &&
        root.querySelector('[data-tab="' + button.dataset.tab + '"].active');
      if (button.dataset.tab === 'profile') {
        root.querySelector('#dashEditorContent').innerHTML = profileForm();
        bindProfile();
      } else if (button.dataset.tab === 'staff') {
        await openStaffTab(viewGeneration, restaurantId);
      } else if (button.dataset.tab === 'domain') {
        await openDomainTab(viewGeneration, restaurantId);
      } else if (button.dataset.tab === 'menu') {
        try {
          const nextMenu = await listMenu(client, restaurantId);
          if (!isCurrent()) return;
          menu = nextMenu;
          root.querySelector('#dashEditorContent').innerHTML = menuView();
          bindMenu();
        } catch (error) {
          if (isCurrent()) status(error.message);
        }
      } else if (button.dataset.tab === 'orders') {
        try {
          const nextOrders = await listRestaurantOrders(client, restaurantId);
          if (!isCurrent()) return;
          orders = nextOrders;
          orderSnapshotRestaurantId = restaurantId;
          orderStatusSnapshot = new Map(orders.map(order => [order.id, order.status]));
          root.querySelector('#dashEditorContent').innerHTML = ordersView();
          bindOrders();
        } catch (error) {
          if (isCurrent()) status(error.message);
        }
      }
      if (button.dataset.tab !== 'orders' && isCurrent()) startOrderAlerts();
    }));
    bindProfile();
    root.querySelector('#dashPublish')?.addEventListener('click',async event=>{
      const button=event.currentTarget;
      if(button.disabled)return;
      const originalLabel=button.textContent;
      button.disabled=true;
      button.textContent='جارٍ تحديث حالة الموقع…';
      try{
        activeRestaurant=await setRestaurantPublished(client,activeRestaurant.id,activeRestaurant.status!=='published');
        await loadRestaurants();
        status(activeRestaurant.status==='published'?'تم نشر الموقع.':'تم إيقاف النشر.');
        workspace();
      }catch(err){
        status(err.message);
        button.disabled=false;
        button.textContent=originalLabel;
      }
    });
  }
  function bindProfile(){
    const profile = root.querySelector('#dashProfile');
    const templateInputs = [...(profile?.querySelectorAll('input[name="template"]') || [])];
    const templatePreview = profile?.querySelector('#dashTemplatePreview');
    const syncTemplatePreview = templateId => {
      if (templatePreview) templatePreview.href = `/r/${encodeURIComponent(activeRestaurant.slug)}?preview=1&template=${encodeURIComponent(templateId)}`;
    };
    templateInputs.forEach(input => input.addEventListener('change', async event => {
      if (!event.currentTarget.checked) return;
      const selectedTemplate = event.currentTarget.value;
      const previousTemplate = activeRestaurant.template || 'signature';
      if (selectedTemplate === previousTemplate) return;
      templateInputs.forEach(option => { option.disabled = true; });
      try {
        activeRestaurant = await updateRestaurant(client, activeRestaurant.id, { template: selectedTemplate });
        syncTemplatePreview(selectedTemplate);
        status('تم حفظ التصميم الجديد. افتح «معاينة التصميم المختار» لمشاهدة الموقع.');
      } catch (error) {
        const previous = profile.querySelector(`input[name="template"][value="${previousTemplate}"]`);
        if (previous) previous.checked = true;
        syncTemplatePreview(previousTemplate);
        status(error.message);
      } finally {
        templateInputs.forEach(option => { option.disabled = false; });
      }
    }));
    root.querySelector('#dashProfile')?.addEventListener('submit',async e=>{
      e.preventDefault();
      const form=e.currentTarget;
      const button=form.querySelector('button[type="submit"]');
      if(button?.disabled)return;
      const originalLabel=button?.textContent;
      if(button){button.disabled=true;button.textContent='جارٍ حفظ بيانات المطعم…';}
      const data=new FormData(form);
      const logo=data.get('logo_file'); const cover=data.get('cover_file');
      const changes=Object.fromEntries(data); delete changes.logo_file; delete changes.cover_file;
      if (changes.currency === activeRestaurant.currency) delete changes.currency;
      try{
        for (const [label, file] of [['الشعار', logo], ['صورة الغلاف', cover]]) {
          if (!file?.size) continue;
          if (file.size > 5 * 1024 * 1024) throw new Error(`حجم ${label} يجب ألا يتجاوز 5 ميغابايت.`);
          if (!['image/jpeg','image/png','image/webp'].includes(file.type)) {
            throw new Error(`صيغة ${label} غير مدعومة. اختَر JPG أو PNG أو WebP من معرض الصور.`);
          }
        }
        activeRestaurant=await updateRestaurant(client,activeRestaurant.id,changes);
        if(logo?.size) await uploadRestaurantAsset(client,{restaurantId:activeRestaurant.id,kind:'logo',file:logo});
        if(cover?.size) await uploadRestaurantAsset(client,{restaurantId:activeRestaurant.id,kind:'cover',file:cover});
        await loadRestaurants(); workspace(); status('تم حفظ بيانات المطعم والصور.');
      }catch(err){
        status(err.message);
        if(button){button.disabled=false;button.textContent=originalLabel;}
      }
    });
  }
  const stopOrderAlerts = () => {
    if (orderAlertTimer !== null) window.clearInterval(orderAlertTimer);
    orderAlertTimer = null;
    orderAlertGeneration += 1;
    orderAlertPendingRestaurantId = null;
  };
  function renderOrderAlertBadge() {
    const tab = root.querySelector('[data-tab="orders"]');
    if (!tab) return;
    const count = orders.filter(order => order.status === 'new').length;
    tab.innerHTML = 'الطلبات' + (count ? '<span class="dash-order-alert-badge" data-order-alert-badge>' + count + '</span>' : '');
  }
  function refreshVisibleOrdersIfNeeded() {
    const tab = root.querySelector('[data-tab="orders"]');
    const content = root.querySelector('#dashEditorContent');
    if (!tab?.classList.contains('active') || !content) return;
    content.innerHTML = ordersView();
    bindOrders();
  }
  async function refreshOrderAlerts(restaurantId) {
    if (orderAlertInFlight) {
      orderAlertPendingRestaurantId = restaurantId;
      return;
    }
    orderAlertInFlight = true;
    const requestGeneration = orderAlertGeneration;
    try {
      const latest = await listRestaurantOrders(client, restaurantId);
      if (requestGeneration !== orderAlertGeneration || activeRestaurant?.id !== restaurantId || !root.querySelector('#dashEditorContent')) return;
      if (orderSnapshotRestaurantId !== restaurantId) {
        orderSnapshotRestaurantId = restaurantId;
        orderStatusSnapshot = new Map(latest.map(order => [order.id, order.status]));
        orders = latest;
        renderOrderAlertBadge();
        refreshVisibleOrdersIfNeeded();
        return;
      }
      const changes = diffOrderUpdates(orderStatusSnapshot, latest);
      const recoveredConnection = orderAlertsOffline;
      orderAlertsOffline = false;
      orders = latest;
      orderStatusSnapshot = changes.snapshot;
      renderOrderAlertBadge();
      if (changes.updates.length) refreshVisibleOrdersIfNeeded();
      if (changes.updates.length) {
        const newCount = changes.updates.filter(change => change.type === 'new').length;
        const statusCount = changes.updates.filter(change => change.type === 'status').length;
        const message = newCount && !statusCount ? (newCount === 1 ? 'وصل طلب جديد — افتح تبويب الطلبات للتفاصيل.' : 'وصلت ' + newCount + ' طلبات جديدة — افتح تبويب الطلبات للتفاصيل.') : 'وصل تحديث جديد على حالة أحد الطلبات.';
        status(recoveredConnection ? 'عاد الاتصال بالإنترنت. ' + message : message);
      } else if (recoveredConnection) {
        status('عاد الاتصال بالإنترنت، وتحديث الطلبات يعمل الآن.');
      }
    } catch (error) {
      if (requestGeneration === orderAlertGeneration && activeRestaurant?.id === restaurantId) {
        if (!orderAlertsOffline) status('تعذر الاتصال لتحديث الطلبات تلقائياً. تحقق من الإنترنت؛ ستتم إعادة المحاولة تلقائياً.', { duration: 0 });
        orderAlertsOffline = true;
      }
    } finally {
      orderAlertInFlight = false;
      const pendingRestaurantId = orderAlertPendingRestaurantId;
      orderAlertPendingRestaurantId = null;
      if (pendingRestaurantId && activeRestaurant?.id === pendingRestaurantId && root.querySelector('#dashEditorContent')) {
        void refreshOrderAlerts(pendingRestaurantId);
      }
    }
  }
  function startOrderAlerts() {
    stopOrderAlerts();
    if (!activeRestaurant || !['owner','manager'].includes(activeRole) || !root.querySelector('[data-tab="orders"]')) return;
    const restaurantId = activeRestaurant.id;
    orderAlertsOffline = false;
    refreshOrderAlerts(restaurantId);
    orderAlertTimer = window.setInterval(() => refreshOrderAlerts(restaurantId), 15000);
  }
  function bindOrders(){
    stopOrdersPolling();
    const restaurantId = activeRestaurant?.id;
    if (!restaurantId) return;
    if (orderSnapshotRestaurantId !== restaurantId) {
      orderSnapshotRestaurantId = restaurantId;
      orderStatusSnapshot = new Map(orders.map(order => [order.id, order.status]));
    }

    const refresh = async ({ manual = false } = {}) => {
      if (ordersPollInFlight) return;
      ordersPollInFlight = true;
      const requestSequence = ++ordersRefreshSequence;
      const button = root.querySelector('#dashRefreshOrders');
      if (manual && button) { button.disabled = true; button.textContent = 'جارٍ التحديث…'; }
      try {
        const latest = await listRestaurantOrders(client, restaurantId);
        if (requestSequence !== ordersRefreshSequence || activeRestaurant?.id !== restaurantId || !root.querySelector('#dashRefreshOrders')) return;
        const recoveredConnection = orderAlertsOffline;
        orderAlertsOffline = false;
        const changes = diffOrderUpdates(orderStatusSnapshot, latest);
        orders = latest;
        orderStatusSnapshot = changes.snapshot;
        renderOrderAlertBadge();
        if (changes.updates.length || manual) {
          root.querySelector('#dashEditorContent').innerHTML = ordersView();
          bindOrders();
          if (changes.updates.length) {
            const newOrders = changes.updates.filter(change => change.type === 'new');
            const changedStatuses = changes.updates.filter(change => change.type === 'status');
            const statusNames = { new: 'جديد', confirmed: 'تم التأكيد', preparing: 'قيد التحضير', ready: 'جاهز', completed: 'مكتمل', cancelled: 'ملغي' };
            let message;
            if (newOrders.length && !changedStatuses.length) {
              message = newOrders.length === 1
                ? `وصل طلب جديد #${newOrders[0].order.id.slice(0, 8)}`
                : `وصلت ${newOrders.length} طلبات جديدة`;
            } else if (changedStatuses.length && !newOrders.length) {
              const change = changedStatuses[0];
              message = changedStatuses.length === 1
                ? `تغيّرت حالة الطلب #${change.order.id.slice(0, 8)} إلى ${statusNames[change.order.status] || change.order.status}`
                : `تغيّرت حالة ${changedStatuses.length} طلبات`;
            } else {
              message = `وصلت تحديثات جديدة على ${changes.updates.length} طلبات`;
            }
            status(recoveredConnection ? 'عاد الاتصال بالإنترنت. ' + message : message);
          } else if (manual) {
            status('تم تحديث قائمة الطلبات.');
          } else if (recoveredConnection) {
            status('عاد الاتصال بالإنترنت، وتحديث الطلبات يعمل الآن.');
          }
        } else if (manual) {
          status('قائمة الطلبات محدثة بالفعل.');
        } else if (recoveredConnection) {
          status('عاد الاتصال بالإنترنت، وتحديث الطلبات يعمل الآن.');
        }
      } catch (error) {
        if (requestSequence === ordersRefreshSequence && activeRestaurant?.id === restaurantId && root.querySelector('#dashRefreshOrders')) {
          if (!orderAlertsOffline) status('تعذر الاتصال لتحديث الطلبات تلقائياً. تحقق من الإنترنت؛ ستتم إعادة المحاولة تلقائياً.', { duration: 0 });
          orderAlertsOffline = true;
        }
      } finally {
        ordersPollInFlight = false;
        const currentButton = root.querySelector('#dashRefreshOrders');
        if (manual && currentButton) { currentButton.disabled = false; currentButton.textContent = 'تحديث الطلبات ↻'; }
      }
    };

    root.querySelector('#dashRefreshOrders')?.addEventListener('click', () => refresh({ manual: true }));
    root.querySelectorAll('[data-order-status]').forEach(select => select.addEventListener('change', async () => {
      stopOrdersPolling();
      const previous = orders.find(order => order.id === select.dataset.orderStatus)?.status;
      const nextStatus = select.value;
      select.disabled = true;
      try {
        const updatedOrder = await updateRestaurantOrderStatus(client, restaurantId, select.dataset.orderStatus, nextStatus, previous);
        if (activeRestaurant?.id !== restaurantId || !root.querySelector('#dashRefreshOrders')) return;
        orders = orders.map(order => order.id === updatedOrder.id ? { ...order, ...updatedOrder } : order);
        orderSnapshotRestaurantId = restaurantId;
        orderStatusSnapshot = new Map(orders.map(order => [order.id, order.status]));
        renderOrderAlertBadge();
        root.querySelector('#dashEditorContent').innerHTML = ordersView();
        bindOrders();
        status('تم تحديث حالة الطلب.');
      } catch (error) {
        if (previous) select.value = previous;
        select.disabled = false;
        if (activeRestaurant?.id === restaurantId && root.querySelector('#dashRefreshOrders')) {
          status('تعذر تحديث حالة الطلب: ' + error.message);
        }
      } finally {
        if (!['owner','manager'].includes(activeRole) && ordersPollTimer === null && activeRestaurant?.id === restaurantId && root.querySelector('#dashRefreshOrders')) {
          ordersPollTimer = window.setInterval(() => refresh(), 15000);
        }
      }
    }));

    root.querySelectorAll('[data-order-cancel]').forEach(button => button.addEventListener('click', async () => {
      const orderId = button.dataset.orderCancel;
      const order = orders.find(item => item.id === orderId);
      if (!order || !confirm('تأكيد إلغاء الطلب؟ سيبقى محفوظاً في سجل الطلبات، ويمكنك إبلاغ الزبون عبر واتساب.')) return;
      button.disabled = true;
      try {
        const updatedOrder = await updateRestaurantOrderStatus(client, restaurantId, orderId, 'cancelled', order.status);
        if (activeRestaurant?.id !== restaurantId || !root.querySelector('#dashRefreshOrders')) return;
        orders = orders.map(item => item.id === orderId ? { ...item, ...updatedOrder } : item);
        orderStatusSnapshot = new Map(orders.map(item => [item.id, item.status]));
        renderOrderAlertBadge();
        root.querySelector('#dashEditorContent').innerHTML = ordersView();
        bindOrders();
        status('تم إلغاء الطلب وحفظه في السجل. استخدم زر واتساب لإبلاغ الزبون.');
      } catch (error) {
        button.disabled = false;
        status('تعذر إلغاء الطلب: ' + error.message);
      }
    }));
    root.querySelectorAll('[data-order-delete]').forEach(button => button.addEventListener('click', async () => {
      const orderId = button.dataset.orderDelete;
      const order = orders.find(item => item.id === orderId);
      if (!order || !confirm('حذف الطلب بالكامل وبشكل نهائي؟ ستُحذف تفاصيل أصنافه أيضاً، ولا يمكن التراجع عن العملية. إذا تريد الاحتفاظ به في السجل اختر «إلغاء الطلب» بدلاً من الحذف.')) return;
      button.disabled = true;
      button.textContent = 'جارٍ حذف الطلب…';
      try {
        await deleteRestaurantOrder(client, restaurantId, orderId);
        if (activeRestaurant?.id !== restaurantId || !root.querySelector('#dashRefreshOrders')) return;
        orders = orders.filter(item => item.id !== orderId);
        orderStatusSnapshot = new Map(orders.map(item => [item.id, item.status]));
        renderOrderAlertBadge();
        root.querySelector('#dashEditorContent').innerHTML = ordersView();
        bindOrders();
        status('تم حذف الطلب بالكامل من سجل المطعم.');
      } catch (error) {
        button.disabled = false;
        button.textContent = 'حذف الطلب بالكامل';
        status('تعذر حذف الطلب: ' + error.message);
      }
    }));
    root.querySelectorAll('[data-order-edit-open]').forEach(button => button.addEventListener('click', () => {
      const form = root.querySelector('[data-order-edit-form="' + button.dataset.orderEditOpen + '"]');
      if (form) { form.hidden = false; button.hidden = true; }
    }));
    root.querySelectorAll('[data-order-edit-close]').forEach(button => button.addEventListener('click', () => {
      const id = button.dataset.orderEditClose;
      const form = root.querySelector('[data-order-edit-form="' + id + '"]');
      const opener = root.querySelector('[data-order-edit-open="' + id + '"]');
      if (form) form.hidden = true;
      if (opener) opener.hidden = false;
    }));
    root.querySelectorAll('[data-order-line-add]').forEach(button => button.addEventListener('click', () => {
      const form = button.closest('form');
      const row = document.createElement('div');
      row.className = 'dash-order-edit-row';
      row.innerHTML = `<select name="menu_item_id" required><option value="">اختر وجبة أو مشروب</option>${menu.items.filter(item=>item.status==='available').map(item=>`<option value="${esc(item.id)}">${esc(item.name)} — ${money(item.price_minor,item.currency)}</option>`).join('')}</select><input name="quantity" type="number" min="1" max="50" value="1" required aria-label="الكمية"><button type="button" class="dash-danger" data-order-line-remove>حذف</button>`;
      form.querySelector('.dash-order-editor-rows')?.append(row);
    }));
    // Delegate removal clicks so rows added after opening the editor are removable too.
    root.querySelectorAll('[data-order-edit-form]').forEach(form => {
      form.addEventListener('click', event => {
        const removeButton = event.target.closest('[data-order-line-remove]');
        if (!removeButton || !form.contains(removeButton)) return;
        const row = removeButton.closest('.dash-order-edit-row');
        if (!row) return;
        const rows = form.querySelectorAll('.dash-order-edit-row');
        if (rows.length <= 1) {
          status('لازم يبقى صنف واحد على الأقل بالطلب. إذا تريد إلغاء الطلب استخدم زر إلغاء الطلب.');
          return;
        }
        row.remove();
        status('تمت إزالة الصنف من التعديل. اضغط حفظ التعديل حتى ينحفظ الطلب.');
      });
    });
    root.querySelectorAll('[data-order-edit-form]').forEach(form => form.addEventListener('submit', async event => {
      event.preventDefault();
      if (form.dataset.saving === 'true') return;
      const orderId = form.dataset.orderEditForm;
      const rows = [...form.querySelectorAll('.dash-order-edit-row')];
      const items = rows.map(row => ({ menu_item_id: row.querySelector('[name="menu_item_id"]')?.value, quantity: Number(row.querySelector('[name="quantity"]')?.value) }));
      if (!items.length || items.some(item => !item.menu_item_id || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 50)) {
        status('تأكد من اختيار الأصناف وتحديد كمية صحيحة لكل صنف.'); return;
      }
      form.dataset.saving = 'true';
      const saveButton = form.querySelector('button[type="submit"]');
      saveButton.disabled = true;
      try {
        const updatedOrder = await editRestaurantOrderItems(client, restaurantId, orderId, items);
        if (activeRestaurant?.id !== restaurantId || !root.querySelector('#dashRefreshOrders')) return;
        orders = orders.map(order => order.id === orderId ? updatedOrder : order);
        orderSnapshotRestaurantId = restaurantId;
        orderStatusSnapshot = new Map(orders.map(order => [order.id, order.status]));
        renderOrderAlertBadge();
        root.querySelector('#dashEditorContent').innerHTML = ordersView();
        bindOrders();
        status('تم حفظ تعديل الطلب وإعادة حساب المجموع. أرسل تفاصيل التعديل للزبون عبر زر واتساب.');
      } catch (error) {
        status('تعذر تعديل الطلب: ' + error.message);
        form.dataset.saving = 'false';
        saveButton.disabled = false;
      }
    }));
    // Orders are polled while this tab is open because the orders table is not
    // currently included in the project's Realtime publication.
    // Owners and managers use the shared background alert poller; avoid a second
    // simultaneous 15-second request loop while the orders tab is open.
    if (!['owner','manager'].includes(activeRole)) {
      ordersPollTimer = window.setInterval(() => refresh({ notify: true }), 15000);
    }
  }
  function bindMenu(){
    root.querySelector('#dashCategoryForm')?.addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget;const d=Object.fromEntries(new FormData(form));const button=form.querySelector('button[type="submit"]');const duplicate=findDuplicateCategory(menu.categories,d.name);if(duplicate){status(`هذا القسم موجود مسبقاً باسم «${duplicate.name}». اختر اسماً مختلفاً أو عدّل القسم الموجود.`);return;}button.disabled=true;try{await saveMenuCategory(client,activeRestaurant.id,d);menu=await listMenu(client,activeRestaurant.id);root.querySelector('#dashEditorContent').innerHTML=menuView();bindMenu();status('تمت إضافة القسم.');}catch(err){status(err.message);button.disabled=false;}});
    root.querySelectorAll('[data-category-form]').forEach(form=>form.addEventListener('submit',async event=>{
      event.preventDefault();
      const values=Object.fromEntries(new FormData(form));
      const button=form.querySelector('button[type="submit"]');
      const duplicate=findDuplicateCategory(menu.categories,values.name,form.dataset.categoryForm);
      if(duplicate){status(`لا يمكن تغيير الاسم؛ يوجد قسم آخر باسم «${duplicate.name}».`);return;}
      button.disabled=true;
      try{
        await saveMenuCategory(client,activeRestaurant.id,{
          ...values,
          id:form.dataset.categoryForm,
          sort_order:Number(values.sort_order),
          is_visible:form.elements.is_visible.checked
        });
        menu=await listMenu(client,activeRestaurant.id);
        root.querySelector('#dashEditorContent').innerHTML=menuView();
        bindMenu();
        status('تم حفظ إعدادات القسم.');
      }catch(error){status('تعذر حفظ القسم: '+error.message);button.disabled=false;}
    }));
    root.querySelector('#dashItemForm')?.addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget;const button=form.querySelector('button[type="submit"]');const d=Object.fromEntries(new FormData(form));const imageFile=d.image_file;delete d.image_file;const {price: enteredPrice,...itemFields}=d;button.disabled=true;try{let categoryId=itemFields.category_id;if(categoryId.startsWith('__new_category__:')){const categoryName=categoryId.slice('__new_category__:'.length);let category=menu.categories.find(c=>String(c.name||'').trim().toLocaleLowerCase()===categoryName.toLocaleLowerCase());if(!category)category=await saveMenuCategory(client,activeRestaurant.id,{name:categoryName,sort_order:menu.categories.length});categoryId=category.id;}const created=await saveMenuItem(client,activeRestaurant.id,{...itemFields,category_id:categoryId,price_minor:toMinorUnits(enteredPrice,activeRestaurant.currency),image_url:itemFields.image_url,currency:activeRestaurant.currency});if(imageFile?.size){try{await uploadRestaurantAsset(client,{restaurantId:activeRestaurant.id,kind:'menu-item',menuItemId:created.id,file:imageFile});}catch(imageError){menu=await listMenu(client,activeRestaurant.id);root.querySelector('#dashEditorContent').innerHTML=menuView();bindMenu();status('تمت إضافة الوجبة، لكن تعذر رفع صورتها: '+imageError.message);return;}}menu=await listMenu(client,activeRestaurant.id);root.querySelector('#dashEditorContent').innerHTML=menuView();bindMenu();status('تمت إضافة الوجبة بنجاح.');}catch(err){status('تعذر إضافة الوجبة: '+err.message);button.disabled=false;}});
    root.querySelectorAll('[data-category-delete]').forEach(button=>button.addEventListener('click',async()=>{
      if(button.disabled) return;
      const categoryId=button.dataset.categoryDelete;
      const categoryItems=menu.items.filter(item=>item.category_id===categoryId);
      let targetId=root.querySelector('[data-category-move="'+categoryId+'"]')?.value || '';
      const isSuggestedTarget=targetId.startsWith('__new_category__:');
      if(categoryItems.length && !isSuggestedTarget && !menu.categories.some(category=>category.id===targetId && category.id!==categoryId)){
        status('اختر قسماً بديلاً لنقل الوجبات إليه قبل حذف هذا القسم.');
        return;
      }
      const message=categoryItems.length
        ? 'سيتم نقل '+categoryItems.length+' وجبة إلى القسم المحدد، ثم حذف هذا القسم. هل تريد المتابعة؟'
        : 'حذف هذا القسم الفارغ؟ لا يمكن التراجع عن الحذف.';
      if(!confirm(message)) return;
      button.disabled=true;
      try{
        if(categoryItems.length && isSuggestedTarget){
          const categoryName=targetId.slice('__new_category__:'.length);
          let createdCategory=menu.categories.find(category=>String(category.name||'').trim().toLocaleLowerCase()===categoryName.toLocaleLowerCase());
          if(!createdCategory) createdCategory=await saveMenuCategory(client,activeRestaurant.id,{name:categoryName,sort_order:menu.categories.length});
          targetId=createdCategory.id;
        }
        for(const item of categoryItems){
          await saveMenuItem(client,activeRestaurant.id,{
            id:item.id,
            category_id:targetId,
            name:item.name,
            description:item.description || '',
            image_url:item.image_url || null,
            price_minor:item.price_minor,
            currency:item.currency || activeRestaurant.currency,
            status:item.status || 'available',
            sort_order:Number(item.sort_order)||0
          });
        }
        await deleteMenuCategory(client,activeRestaurant.id,categoryId);
        menu=await listMenu(client,activeRestaurant.id);
        root.querySelector('#dashEditorContent').innerHTML=menuView();
        bindMenu();
        status(categoryItems.length?'تم نقل الوجبات وحذف القسم بنجاح.':'تم حذف القسم بنجاح.');
      }catch(error){status('تعذر إكمال حذف القسم: '+error.message+' يمكنك إعادة المحاولة؛ الوجبات التي نُقلت بالفعل بقيت محفوظة.');button.disabled=false;}
    }));
    root.querySelectorAll('[data-item-form]').forEach(form=>form.addEventListener('submit',async e=>{
      e.preventDefault();
      const button=form.querySelector('button[type="submit"]');
      if(button?.disabled)return;
      const originalLabel=button?.textContent;
      if(button){button.disabled=true;button.textContent='جارٍ حفظ الوجبة…';}
      const data=Object.fromEntries(new FormData(form));
      const {price: enteredPrice,...itemFields}=data;
      const itemId=form.dataset.itemForm;
      const existing=menu.items.find(item=>item.id===itemId);
      try{
        let categoryId=itemFields.category_id;
        if(categoryId.startsWith('__new_category__:')){
          const categoryName=categoryId.slice('__new_category__:'.length);
          let category=menu.categories.find(c=>String(c.name||'').trim().toLocaleLowerCase()===categoryName.toLocaleLowerCase());
          if(!category) category=await saveMenuCategory(client,activeRestaurant.id,{name:categoryName,sort_order:menu.categories.length});
          categoryId=category.id;
        }
        const digits=currencyDigits(activeRestaurant.currency);
        await saveMenuItem(client,activeRestaurant.id,{...itemFields,category_id:categoryId,id:itemId,price_minor:toMinorUnits(enteredPrice,activeRestaurant.currency),image_url:existing?.image_url||null,currency:activeRestaurant.currency});
        menu=await listMenu(client,activeRestaurant.id);
        root.querySelector('#dashEditorContent').innerHTML=menuView();
        bindMenu();
        status('تم حفظ تعديلات الوجبة.');
      }catch(error){
        status(error.message);
        if(button){button.disabled=false;button.textContent=originalLabel;}
      }
    }));
    root.querySelectorAll('[data-item-delete]').forEach(button=>button.addEventListener('click',async()=>{
      if(!confirm('هل تريد حذف هذه الوجبة نهائياً؟'))return;
      button.disabled=true;
      try{
        await deleteMenuItem(client,activeRestaurant.id,button.dataset.itemDelete);
        menu=await listMenu(client,activeRestaurant.id);
        root.querySelector('#dashEditorContent').innerHTML=menuView();
        bindMenu();
        status('تم حذف الوجبة.');
      }catch(error){status(error.message);button.disabled=false;}
    }));
    root.querySelectorAll('[data-item-image]').forEach(input=>input.addEventListener('change',async()=>{const file=input.files?.[0];if(!file)return;input.disabled=true;try{await uploadRestaurantAsset(client,{restaurantId:activeRestaurant.id,kind:'menu-item',menuItemId:input.dataset.itemImage,file});menu=await listMenu(client,activeRestaurant.id);root.querySelector('#dashEditorContent').innerHTML=menuView();bindMenu();status('تم تغيير صورة الوجبة وحفظها.');}catch(error){status('تعذر تغيير الصورة: '+error.message);input.disabled=false;}finally{input.value='';}}));
  }
  function createForm(){
    const area=root.querySelector('.dash-work');
    const metadata=user?.user_metadata||{};
    area.innerHTML=`<div class="dash-panel-head"><div><div class="dash-kicker">NEW RESTAURANT</div><h2>أنشئ موقع مطعمك</h2><p>أدخل البيانات الأساسية الآن، ويمكنك إضافة الشعار والصور وتخصيص الهوية من لوحة المطعم.</p></div></div><form id="dashCreateForm" class="dash-form-grid"><label>اسم المطعم المعتمد<input name="name" required minlength="2" maxlength="100" value="${esc(restaurantApplication?.business_name||'')}" placeholder="اسم مطعمك"><small>تقدر تعدّل الاسم لاحقاً من لوحة المطعم.</small></label><label>الرابط الخاص بالإنجليزية<input name="slug" required pattern="[a-z0-9-]{3,60}" placeholder="your-restaurant"><small>سيكون رابط موقعك: /r/اسم-الرابط</small></label><label>وصف المطعم<textarea name="description" maxlength="1000" placeholder="نبذة قصيرة عن مطعمك"></textarea></label><label>رقم الهاتف<input name="phone" type="tel" inputmode="tel" value="${esc(metadata.phone||'')}" maxlength="30" placeholder="+9647XXXXXXXXX"></label><label>رقم واتساب<input name="whatsapp" type="tel" inputmode="tel" maxlength="30" placeholder="+9647XXXXXXXXX"></label><label>عنوان المطعم<input name="address" maxlength="250" placeholder="المدينة والمنطقة والشارع"></label><label>العملة<select name="currency"><option>IQD</option><option>USD</option><option>SAR</option><option>AED</option><option>KWD</option><option>EUR</option></select></label><button class="dash-primary" type="submit">إنشاء موقعي كمسودة</button><button class="dash-quiet" type="button" id="dashCancelCreate">إلغاء</button></form>`;
    root.querySelector('#dashCancelCreate').addEventListener('click',workspace);
    root.querySelector('#dashCreateForm').addEventListener('submit',async e=>{
      e.preventDefault();
      const form=e.currentTarget;
      const button=form.querySelector('button[type="submit"]');
      if(button.disabled)return;
      button.disabled=true;
      button.textContent='جارٍ إنشاء موقعك…';
      let restaurantCreated=false;
      try{
        const d=Object.fromEntries(new FormData(form));
        activeRestaurant=await createRestaurant(client,d);
        restaurantCreated=true;
        activeRole='owner';
        restaurantApplication=null;
        applicationWorkspaceOpen=false;
        onboardingRequested=false;
        const cleanUrl=new URL(location.href);
        cleanUrl.searchParams.delete('onboarding');
        cleanUrl.searchParams.delete('signup');
        history.replaceState({},'',cleanUrl.pathname+cleanUrl.search+cleanUrl.hash);
        await loadRestaurants();
        await loadSubscriptionStatus();
        await loadSubscriptionNotifications();
        workspace();
        status('تم إنشاء موقعك كمسودة. أكمل الشعار والقائمة ثم عاين الموقع قبل النشر.');
      }catch(err){
        if(restaurantCreated){
          workspace();
          status('تم إنشاء المطعم كمسودة، لكن تعذر تحميل بعض بيانات اللوحة. حدّث الصفحة لإكمال التحميل.');
        }else{
          status(err.message);
          button.disabled=false;
          button.textContent='إنشاء موقعي كمسودة';
        }
      }
    });
  }
  async function loadRestaurants(){restaurants=await listMyRestaurants(client);if(activeRestaurant){activeRestaurant=restaurants.find(r=>r.id===activeRestaurant.id)||null;if(!activeRestaurant)activeRole=null;}}
  async function loadSubscriptionStatus(restaurantId = activeRestaurant?.id){if(!restaurantId)return;const {data,error}=await client.rpc('my_restaurant_subscription_status');if(error)throw error;if(activeRestaurant?.id===restaurantId)subscriptionStatus=(data||[]).find(row=>row.restaurant_id===restaurantId)||null;}
  async function loadSubscriptionNotifications(restaurantId = activeRestaurant?.id){if(!restaurantId)return;const {data,error}=await client.from('subscription_notifications').select('id,notification_type,title,message,period_end,read_at,created_at').eq('restaurant_id',restaurantId).order('created_at',{ascending:false}).limit(10);if(error)throw error;if(activeRestaurant?.id===restaurantId)subscriptionNotifications=data||[];}
  async function selectRestaurant(id) {
    applicationWorkspaceOpen=false;
    const selectionGeneration = ++restaurantSelectionGeneration;
    ++editorViewGeneration;
    stopOrderAlerts();
    stopOrdersPolling();
    orders = [];
    orderSnapshotRestaurantId = null;
    orderStatusSnapshot = new Map();
    orderAlertsOffline = false;
    activeRestaurant = restaurants.find(restaurant => restaurant.id === id) || null;
    activeRole = null;
    staffInviteLink = '';
    subscriptionStatus = null;
    subscriptionNotifications = [];
    restaurantDomain = null;
    const selectedRestaurant = activeRestaurant;
    if (!selectedRestaurant) { workspace(); return; }
    const isCurrentSelection = () => selectionGeneration === restaurantSelectionGeneration &&
      activeRestaurant?.id === selectedRestaurant.id;
    try {
      const role = await getMyRestaurantRole(client, selectedRestaurant.id);
      if (!isCurrentSelection()) return;
      if (!['owner', 'manager', 'editor'].includes(role)) throw new Error('حسابك لا يملك عضوية فعّالة في هذا المطعم.');
      activeRole = role;
      const nextMenu = await listMenu(client, selectedRestaurant.id);
      if (!isCurrentSelection()) return;
      menu = nextMenu;
      await Promise.all([
        loadSubscriptionStatus(selectedRestaurant.id),
        loadSubscriptionNotifications(selectedRestaurant.id)
      ]);
      if (!isCurrentSelection()) return;
      workspace();
    } catch (error) {
      if (isCurrentSelection()) status(error.message);
    }
  }
  async function render(){
    let renderNotice='';
    try{
      user=await getCurrentUser(client);
      if(!user){authView();return;}
      if(passwordRecoveryRequested){passwordRecoveryView();return;}
      await loadRestaurants();
      if(pendingStaffInviteToken){
        const accepted=await acceptRestaurantStaffInvitation(client,pendingStaffInviteToken);
        pendingStaffInviteToken=null;onboardingRequested=false;
        await loadRestaurants();
        activeRestaurant=restaurants.find(r=>r.id===accepted.restaurant_id)||null;
        renderNotice='تم قبول الدعوة وإضافة حسابك إلى المطعم.';
      }
      restaurantApplication=await getMyRestaurantApplication(client);
      if(onboardingRequested&&restaurants.length) onboardingRequested=false;
      if(activeRestaurant){
        activeRole=await getMyRestaurantRole(client,activeRestaurant.id);
        if(!['owner','manager','editor'].includes(activeRole))throw new Error('حسابك لا يملك عضوية فعّالة في هذا المطعم.');
        menu=await listMenu(client,activeRestaurant.id);
        await loadSubscriptionStatus();
        await loadSubscriptionNotifications();
      }
      workspace();
      if(renderNotice)status(renderNotice);
    }catch(e){
      shell('<section class="dash-empty"><h2>تعذر تحميل لوحة التحكم</h2><p>'+esc(e.message)+'</p><button id="dashRetry" class="dash-primary">إعادة المحاولة</button></section>');
      root.querySelector('#dashRetry')?.addEventListener('click',render);
    }
  }
  client.auth.onAuthStateChange((event, session) => {
    if (event !== 'PASSWORD_RECOVERY') return;
    user = session?.user || null;
    passwordRecoveryRequested = true;
    passwordRecoveryView();
  });
  await render();
}