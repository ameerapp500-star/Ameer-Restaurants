import './style.css';
import { getPlatformClient } from './lib/supabase-client.js';
import { mountDashboard } from './lib/dashboard-ui.js';
import { mountPlatformAdmin } from './lib/platform-admin-ui.js';
import { renderRestaurantRoute } from './lib/storefront.js';

const templates = [
 {id:'signature',name:'Signature',ar:'سيغنتشر',label:'فاخر وأنيق',desc:'أناقة داكنة وتفاصيل راقية للمطاعم الراقية.',cls:'signature'},
 {id:'minimal',name:'Minimal',ar:'مينيمال',label:'عصري وهادئ',desc:'مساحات نظيفة وصور واضحة تبرز أطباقك.',cls:'minimal'},
 {id:'vibrant',name:'Vibrant',ar:'فايبرنت',label:'حيوي وجريء',desc:'ألوان نابضة تناسب المطاعم العصرية.',cls:'vibrant'}
];
const app=document.querySelector('#app');
app.innerHTML=`
<header class="nav"><a class="brand" href="#"><span class="brand-mark">A<span>.</span></span><span class="brand-name"><b>AMEER</b><small>RESTAURANTS</small></span></a><nav><a href="#how">كيف تعمل</a><a href="#designs">التصاميم</a><a href="#about">عن المنصة</a><a href="/dashboard">لوحة التحكم</a></nav><a class="nav-cta" href="#designs">ابدأ الآن <i>↗</i></a><button class="menu" aria-label="فتح القائمة">☰</button></header>
<main>
<section class="hero">
 <div class="hero-copy"><div class="eyebrow"><i></i> YOUR RESTAURANT. YOUR IDENTITY.</div><h1>موقع يليق<br> <em>باسم مطعمك.</em></h1><p>نصمم لك مساحة رقمية مستقلة لمطعمك. اختر الشكل الذي تحبه، ثم أضف اسمك وشعارك وصور أطباقك وأسعارك بنفسك.</p><div class="actions"><a class="gold-btn" href="#designs">اكتشف التصاميم <span>↗</span></a><a class="quiet-link" href="#how">تعرف على الطريقة <span>←</span></a></div><div class="hero-note"><span class="note-symbol">✳</span><span>منصتك لبناء موقع مطعمك<br><b>بكل تفاصيله، وبقرارك أنت.</b></span></div></div>
 <div class="hero-visual"><div class="visual-orbit"></div><div class="browser"><div class="browser-top"><span></span><span></span><span></span><small>yourrestaurant.com</small></div><div class="restaurant-demo"><div class="demo-nav"><b>YOUR<span>PLACE</span></b><small>HOME　 MENU　 ABOUT</small><i>ORDER NOW</i></div><div class="demo-main"><div><small>FRESH · LOCAL · DELICIOUS</small><strong>A little more<br>joy on every plate.</strong><p>Good food brings us together.</p><button>EXPLORE MENU ↗</button></div><div class="dish"><div class="plate"><div class="meal"></div></div><small>CHEF'S SPECIAL</small></div></div><div class="demo-bottom"><span>MADE WITH PASSION</span><span>SCROLL TO EXPLORE ↓</span></div></div></div><div class="float-card float-a"><b>✦</b><span>هوية مستقلة<small>لكل مطعم</small></span></div><div class="float-card float-b"><b>↗</b><span>تحكم كامل<small>بالصور والأسعار</small></span></div><div class="visual-count">01 <i></i> 03</div></div>
</section>
<div class="ticker"><span>موقعك الخاص</span><i>✳</i><span>هويتك البصرية</span><i>✳</i><span>قائمة طعامك</span><i>✳</i><span>إدارتك الكاملة</span></div>
<section class="designs section" id="designs"><div class="section-head"><div><div class="eyebrow">FIND YOUR STYLE</div><h2>ثلاثة تصاميم.<br><em>بصمتك أنت.</em></h2></div><p>اختر نقطة البداية التي تناسب مطعمك. وبعدها خصص الألوان والشعار والصور والمحتوى كما تريد.</p></div><div class="cards" id="templateCards"></div><div class="selected-line"><p id="selectedDescription">اختر التصميم الأقرب لهوية مطعمك.</p><button class="gold-btn" id="chooseBtn">اختيار التصميم <span>↗</span></button></div></section>
<section class="how section" id="how"><div class="section-head"><div><div class="eyebrow">HOW IT WORKS</div><h2>خطوات بسيطة،<br><em>وموقع يحمل اسمك.</em></h2></div><p>أنت تعرف مطعمك أكثر من أي شخص. لذلك جعلنا إدارة تفاصيله بيدك.</p></div><div class="steps"><article><small>01 / CHOOSE</small><div class="step-icon">▧</div><h3>اختر التصميم</h3><p>تصفح النماذج الثلاثة واختر الواجهة التي تعكس أجواء مطعمك.</p></article><article><small>02 / PERSONALIZE</small><div class="step-icon">✳</div><h3>أضف هويتك</h3><p>اسم المطعم، الشعار، الصور، الأطباق، الأقسام والأسعار.</p></article><article><small>03 / PUBLISH</small><div class="step-icon">↗</div><h3>انشر موقعك</h3><p>راجع موقعك وانشره على عنوان مستقل وشاركه مع زبائنك.</p></article></div></section>
<section class="about section" id="about"><div class="about-copy"><div class="eyebrow">MADE FOR RESTAURANTS</div><h2>موقعك ملكك.<br><em>والقرار قرارك.</em></h2><p>كل مطعم يحصل على موقع مستقل. لا نفرض عليك اسماً أو شعاراً أو أسعاراً. نوفر لك الأدوات، وأنت تصنع هوية مطعمك.</p></div><div class="benefits"><div><b>01</b><span><strong>هوية مستقلة</strong><small>شعارك وألوانك وعنوان موقعك.</small></span><i>↗</i></div><div><b>02</b><span><strong>قائمة طعام مرنة</strong><small>أطباقك وصورك وأسعارك وتفاصيلك.</small></span><i>↗</i></div><div><b>03</b><span><strong>إدارة سهلة</strong><small>لوحة تحكم خاصة بصاحب المطعم.</small></span><i>↗</i></div><div><b>04</b><span><strong>قابل للتوسع</strong><small>طلبات ولغات وعملات ودومينات مخصصة.</small></span><i>↗</i></div></div></section>
<section class="closing"><div class="eyebrow">YOUR NEXT CHAPTER STARTS HERE</div><h2>خلّي العالم<br><em>يتعرف على مطعمك.</em></h2><a class="gold-btn" href="#designs">ابدأ باختيار تصميمك <span>↗</span></a></section>
</main><footer><a class="brand" href="#"><span class="brand-mark">A<span>.</span></span><span class="brand-name"><b>AMEER</b><small>RESTAURANTS</small></span></a><p>نصنع المساحة، وأنت تصنع الهوية.</p><small>© 2026 AMEER RESTAURANTS · POWERED BY AMEER</small></footer>
<div class="modal" id="startModal" aria-hidden="true"><div class="modal-card"><button class="modal-close" aria-label="إغلاق">×</button><div class="eyebrow">YOUR RESTAURANT WEBSITE</div><h2>ابدأ <em>موقعك.</em></h2><p>اختر التصميم الذي تفضله، ثم افتح لوحة التحكم لإنشاء حسابك وإدارة مطعمك. يلزم إعداد اتصال المنصة حتى تعمل الحسابات والحفظ الفعلي.</p><form id="startForm"><label>اسم المطعم<input name="restaurant" required placeholder="مثلاً: مطعم مذاق البيت"></label><label>البريد الإلكتروني<input name="email" type="email" required placeholder="name@example.com"></label><div class="chosen" id="chosenTemplate"></div><button class="gold-btn" type="submit">حفظ الاختيار <span>↗</span></button><p class="form-result" id="formResult" role="status"></p></form></div></div>
`;
const cards=document.querySelector('#templateCards');
let selected='signature';
function drawCards(){cards.innerHTML=templates.map(t=>`<button class="template-card ${t.cls} ${selected===t.id?'active':''}" data-id="${t.id}"><div class="mini-browser"><span></span><span></span><span></span><small>YOUR RESTAURANT</small></div><div class="mini-page"><div class="mini-nav"><b>YOUR PLACE</b><i></i><i></i><i></i></div><div class="mini-hero"><small>EST. 2025 · YOUR CITY</small><strong>${t.id==='signature'?'A taste\nof distinction.':t.id==='minimal'?'Good food.\nGood moments.':'Made to\nmake you smile.'}</strong><em>DISCOVER OUR MENU</em></div><div class="mini-food"><i></i><i></i><i></i></div></div><div class="card-info"><span><b>${t.name}</b><small>${t.ar} · ${t.label}</small></span><i class="check">${selected===t.id?'✓':'↗'}</i></div></button>`).join('');cards.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{selected=b.dataset.id;drawCards();document.querySelector('#selectedDescription').textContent=templates.find(t=>t.id===selected).desc;}));}
drawCards();
function openModal(){const m=document.querySelector('#startModal');m.classList.add('open');m.setAttribute('aria-hidden','false');document.querySelector('#chosenTemplate').textContent='التصميم المختار: '+templates.find(t=>t.id===selected).name;}
document.querySelector('#chooseBtn').addEventListener('click',openModal);
document.querySelector('.nav-cta').addEventListener('click',e=>{e.preventDefault();openModal();});
document.querySelector('.modal-close').addEventListener('click',()=>{document.querySelector('#startModal').classList.remove('open');document.querySelector('#startModal').setAttribute('aria-hidden','true');});
document.querySelector('#startModal').addEventListener('click',e=>{if(e.target.id==='startModal'){e.currentTarget.classList.remove('open');e.currentTarget.setAttribute('aria-hidden','true');}});
document.querySelector('#startForm').addEventListener('submit',e=>{e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));localStorage.setItem('ameer-restaurants-interest',JSON.stringify({...data,template:selected}));document.querySelector('#formResult').textContent='تم حفظ اختيارك التجريبي على هذا الجهاز. التسجيل والنشر الفعلي غير متاحين بعد.';});
document.querySelector('.menu').addEventListener('click',()=>document.querySelector('.nav nav').classList.toggle('show'));


const platformClient = getPlatformClient();
if (window.location.pathname === '/platform-admin' || window.location.pathname === '/platform-admin/') {
  await mountPlatformAdmin(platformClient, app);
} else if (window.location.pathname === '/dashboard' || window.location.pathname === '/dashboard/') {
  await mountDashboard(platformClient, app);
} else if (/^\\/r\\/[a-z0-9-]+\\/?$/.test(window.location.pathname)) {
  if (!platformClient) {
    app.innerHTML = '<main class="storefront-state" dir="rtl"><h1>الموقع غير مهيأ بعد</h1><p>سيظهر موقع المطعم بعد ربط قاعدة بيانات المنصة.</p></main>';
  } else {
    try { await renderRestaurantRoute({ client: platformClient, root: app }); }
    catch (error) { console.error('Restaurant storefront failed:', error); }
  }
}
