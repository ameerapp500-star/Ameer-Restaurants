import './style.css';

const app = document.querySelector('#app');

function mountLandingPage() {
  app.innerHTML = `
  <div class="landing-v2" dir="rtl">
    <header class="lv2-header">
      <a class="lv2-brand" href="/" aria-label="أمير للمطاعم"><span class="lv2-mark">A<span>.</span></span><span><b>AMEER</b><small>RESTAURANTS</small></span></a>
      <button class="lv2-menu" type="button" aria-label="فتح القائمة" aria-expanded="false">☰</button>
      <nav class="lv2-nav"><a href="#experience">التجربة</a><a href="#features">المميزات</a><a href="#steps">كيف نعمل</a></nav>
      <a class="lv2-login" href="/dashboard">دخول أصحاب المطاعم <span>↗</span></a>
    </header>
    <main>
      <section class="lv2-hero">
        <div class="lv2-hero-copy">
          <div class="lv2-kicker"><i></i> مساحة رقمية تليق بمذاقك</div>
          <h1>مطعمك يستحق<br><em>واجهة تشبهه.</em></h1>
          <p>موقع أنيق يحمل اسم مطعمك، يعرض أطباقك بطريقة تفتح الشهية. الخدمة مخصصة لأصحاب المطاعم ومديريها، وبعد مراجعة الطلب تفتح لك أدوات إنشاء موقعك.</p>
          <div class="lv2-actions"><a class="lv2-primary" href="/dashboard?signup=1&onboarding=1">أنشئ موقع مطعمك الآن <span>↗</span></a><a class="lv2-text-link" href="#experience">اكتشف تجربة الموقع <span>←</span></a></div>
          <div class="lv2-proof"><span>✳</span><div><b>لأصحاب المطاعم فقط</b><small>نراجع طلبك قبل فتح إنشاء موقعك.</small></div></div>
        </div>
        <div class="lv2-hero-art" aria-label="معاينة تصميم موقع مطعم">
          <div class="lv2-art-glow"></div>
          <div class="lv2-food-photo"><div class="lv2-food-top"><span>THE ART OF DINING</span><b>01 / 03</b></div><div class="lv2-plate"><div class="lv2-food"></div><i></i></div><div class="lv2-photo-caption"><b>Made to be remembered.</b><small>FRESH · LOCAL · MADE WITH LOVE</small></div></div>
          <div class="lv2-site-card"><div class="lv2-site-bar"><i></i><i></i><i></i><span>yourrestaurant.com</span></div><div class="lv2-site-preview"><div class="lv2-site-nav"><b>YOUR<span>PLACE.</span></b><small>MENU　 ABOUT　 CONTACT</small></div><div class="lv2-site-content"><small>WELCOME TO OUR TABLE</small><strong>A taste<br>of something<br><em>beautiful.</em></strong><span>DISCOVER THE MENU ↗</span></div><div class="lv2-site-footer">GOOD FOOD. GOOD MOOD.</div></div></div>
          <div class="lv2-floating">✦ <span>تجربة خاصة<br><b>لكل مطعم</b></span></div>
        </div>
      </section>
      <div class="lv2-strip"><span>موقع مستقل</span><i>✳</i><span>قائمة طعام تفاعلية</span><i>✳</i><span>إدارة سهلة</span><i>✳</i><span>تجربة سريعة على الهاتف</span></div>
      <section class="lv2-experience" id="experience">
        <div class="lv2-section-intro"><div><div class="lv2-kicker"><i></i> THE RESTAURANT EXPERIENCE</div><h2>مو مجرد قائمة طعام.<br><em>هذه واجهة مطعمك.</em></h2></div><p>نرتب حضور مطعمك على الإنترنت بشكل يليق به؛ صور واضحة، أطباق مرتبة، وأسعار يعرفها الزبون بسهولة.</p></div>
        <div class="lv2-showcase">
          <div class="lv2-showcase-image"><div class="lv2-showcase-stamp">EST.<br>2026</div><div class="lv2-showcase-copy"><small>YOUR PLACE · YOUR STORY</small><b>Every plate<br>has a story.</b><span>EXPLORE OUR MENU ↗</span></div></div>
          <div class="lv2-showcase-details"><div class="lv2-showcase-top"><span>LIVE PREVIEW</span><span>01 — YOUR RESTAURANT</span></div><div class="lv2-menu-row"><div class="lv2-menu-thumb thumb-one"></div><div><b>طبق اليوم</b><small>تفاصيل الطبق ومكوناته</small></div><strong>حسب اختيارك</strong></div><div class="lv2-menu-row"><div class="lv2-menu-thumb thumb-two"></div><div><b>الأطباق المميزة</b><small>صور وأسعار وتفاصيل واضحة</small></div><strong>قائمة مطعمك</strong></div><div class="lv2-menu-row"><div class="lv2-menu-thumb thumb-three"></div><div><b>الأقسام</b><small>تنقل بسيط وسريع بين القائمة</small></div><strong>بترتيبك</strong></div><div class="lv2-showcase-note">هذا نموذج توضيحي، وتفاصيل الموقع تتغير حسب هوية مطعمك.</div></div>
        </div>
      </section>
      <section class="lv2-features" id="features"><div class="lv2-section-intro"><div><div class="lv2-kicker"><i></i> MADE FOR YOUR BUSINESS</div><h2>كل التفاصيل<br><em>بيدك أنت.</em></h2></div><p>أنت صاحب الذوق والقرار. منصتنا تمنحك الأدوات حتى تبقى تفاصيل مطعمك تحت سيطرتك.</p></div><div class="lv2-feature-grid"><article><span>01</span><b>هوية مستقلة</b><p>اسم مطعمك وشعاره وألوانه في موقع يحمل شخصيته.</p><i>↗</i></article><article><span>02</span><b>قائمة مرنة</b><p>أضف الأطباق والأقسام والصور والأسعار وعدّلها متى تشاء.</p><i>↗</i></article><article><span>03</span><b>إدارة سهلة</b><p>لوحة تحكم واضحة تساعدك على متابعة تفاصيل موقعك.</p><i>↗</i></article><article><span>04</span><b>تجربة مريحة</b><p>تصميم متجاوب يشتغل بسلاسة على الهاتف والكمبيوتر.</p><i>↗</i></article></div></section>
      <section class="lv2-steps" id="steps"><div class="lv2-section-intro"><div><div class="lv2-kicker"><i></i> SIMPLE FROM DAY ONE</div><h2>ثلاث خطوات،<br><em>وموقع باسمك.</em></h2></div><p>نبدأ بالنموذج، نضبط التفاصيل معك، وبعدها يصير موقع مطعمك جاهزاً للمشاركة.</p></div><div class="lv2-step-grid"><article><small>01 / PREVIEW</small><span>◫</span><b>شاهد النموذج</b><p>تعرّف على شكل الموقع وطريقة عرض القائمة.</p></article><article><small>02 / PERSONALIZE</small><span>✳</span><b>أضف هويتك</b><p>جهّز الاسم والشعار والصور والأطباق والأسعار.</p></article><article><small>03 / GO LIVE</small><span>↗</span><b>انطلق إلى زبائنك</b><p>انشر موقعك وشاركه مع زبائن مطعمك.</p></article></div></section>
      <section class="lv2-cta"><div class="lv2-kicker"><i></i> YOUR RESTAURANT, ONLINE</div><h2>خلّي حضور مطعمك<br><em>يحچي عنك.</em></h2><p>ابدأ من لوحة التحكم، وخلي هويتك تكون أول شي يشوفه زبونك.</p><a class="lv2-primary" href="/dashboard?signup=1&onboarding=1">أنشئ موقع مطعمك الآن <span>↗</span></a></section>
    </main>
    <footer class="lv2-footer"><a class="lv2-brand" href="/"><span class="lv2-mark">A<span>.</span></span><span><b>AMEER</b><small>RESTAURANTS</small></span></a><p>نصنع المساحة، وأنت تصنع الهوية.</p><small>© 2026 AMEER RESTAURANTS · POWERED BY AMEER</small></footer>
  </div>`;
  const menu = app.querySelector('.lv2-menu');
  const nav = app.querySelector('.lv2-nav');
  menu.addEventListener('click', () => {
    const open = nav.classList.toggle('is-open');
    menu.setAttribute('aria-expanded', String(open));
  });
  nav.querySelectorAll('a').forEach(link => link.addEventListener('click', () => {
    nav.classList.remove('is-open');
    menu.setAttribute('aria-expanded', 'false');
  }));
}

async function mountCurrentRoute() {
  const path = window.location.pathname;

  if (path === '/platform-admin' || path === '/platform-admin/') {
    const { getPlatformClient } = await import('./lib/supabase-client.js');
    const platformClient = getPlatformClient();
    const { mountPlatformAdmin } = await import('./lib/platform-admin-ui.js');
    await mountPlatformAdmin(platformClient, app);
    return;
  }

  if (path === '/dashboard' || path === '/dashboard/') {
    const { getPlatformClient } = await import('./lib/supabase-client.js');
    const platformClient = getPlatformClient();
    const { mountDashboard } = await import('./lib/dashboard-ui.js');
    await mountDashboard(platformClient, app);
    return;
  }

  if (path.startsWith('/r/') && /^\/r\/[a-z0-9-]+\/?$/.test(path)) {
    const { getPlatformClient } = await import('./lib/supabase-client.js');
    const platformClient = getPlatformClient();
    if (!platformClient) {
      app.innerHTML = '<main class="storefront-state" dir="rtl"><h1>الموقع غير مهيأ بعد</h1><p>سيظهر موقع المطعم بعد ربط قاعدة بيانات المنصة.</p></main>';
    } else {
      const { renderRestaurantRoute } = await import('./lib/storefront.js');
      await renderRestaurantRoute({ client: platformClient, root: app });
    }
    return;
  }

  mountLandingPage();
}

mountCurrentRoute().catch((error) => {
  console.error('Application route failed:', error);
  app.innerHTML = '<main class="storefront-state" dir="rtl"><h1>تعذر تحميل الصفحة</h1><p>حدث خطأ أثناء تجهيز الموقع. حاول تحديث الصفحة.</p></main>';
});
