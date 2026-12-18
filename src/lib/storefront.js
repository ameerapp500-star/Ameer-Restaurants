import './storefront.css';
import { getRestaurantSlugFromPath } from './tenant.js';
import { getPublicStorefront } from './restaurant-service.js';
import { submitGuestOrder } from './order-service.js';

const routeRenderTokens = new WeakMap();

function safeColor(value, fallback) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

export async function renderRestaurantRoute({ client, root = document.querySelector('#app'), pathname = window.location.pathname }) {
  const slug = getRestaurantSlugFromPath(pathname);
  if (!slug) return false;
  if (!root) throw new Error('لم يتم العثور على مساحة عرض الموقع.');
  const renderToken = Symbol('storefront-render');
  routeRenderTokens.set(root, renderToken);
  root.innerHTML = '<main dir="rtl" class="storefront-state"><p>جاري تحميل موقع المطعم…</p></main>';
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const preview = searchParams.get('preview') === '1';
    const data = await getPublicStorefront(client, slug, { preview });
    // A slower previous route must never replace a newer restaurant already rendered in this root.
    if (routeRenderTokens.get(root) !== renderToken) return true;
    if (!data) {
      root.innerHTML = '<main dir="rtl" class="storefront-state"><h1>الموقع غير متاح</h1><p>تأكد من الرابط أو تواصل مع المطعم.</p></main>';
      return true;
    }
    const { restaurant, categories, items } = data;
    const allowedTemplates = new Set(['signature','minimal','vibrant','modern','classic','luxury','rustic','fresh']);
    const requestedPreviewTemplate = preview ? searchParams.get('template') : null;
    const activeTemplate = allowedTemplates.has(requestedPreviewTemplate) ? requestedPreviewTemplate : (allowedTemplates.has(restaurant.template) ? restaurant.template : 'signature');
    const safe = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
    const moneyFormatters = new Map();
    const money = (value, currency) => {
      const locale = restaurant.locale === 'en' ? 'en' : 'ar-IQ';
      const key = `${locale}:${currency}`;
      let formatter = moneyFormatters.get(key);
      if (!formatter) {
        formatter = new Intl.NumberFormat(locale, { style: 'currency', currency });
        moneyFormatters.set(key, formatter);
      }
      const digits = formatter.resolvedOptions().maximumFractionDigits;
      return formatter.format(Number(value || 0) / (10 ** digits));
    };
    const itemsByCategory = new Map();
    for (const item of items) {
      if (!itemsByCategory.has(item.category_id)) itemsByCategory.set(item.category_id, []);
      itemsByCategory.get(item.category_id).push(item);
    }
    const visibleCategories = categories
      .map(category => ({ ...category, menuItems: itemsByCategory.get(category.id) || [] }))
      .filter(category => category.menuItems.length);
    const categoryCards = visibleCategories.map(category => {
      const image = category.menuItems.find(item => item.image_url)?.image_url;
      return `<a class="store-category-card" href="#category-${safe(category.id)}">${image ? `<img loading="lazy" decoding="async" src="${safe(image)}" alt="">` : '<span class="store-category-placeholder" aria-hidden="true">✦</span>'}<span class="store-category-shade"></span><span class="store-category-frame"></span><strong>${safe(category.name)}</strong></a>`;
    }).join('');
    const renderItemCard = (item, category) => `<article class="store-item" data-item-status="${safe(item.status || 'available')}" data-store-search="${safe((item.name+' '+(item.description||'')+' '+category.name).toLowerCase())}">${item.image_url ? `<img loading="lazy" decoding="async" width="108" height="108" src="${safe(item.image_url)}" alt="${safe(item.name)}">` : '<div class="store-item-image-placeholder" aria-hidden="true">✦</div>'}<div class="store-item-info"><h3>${safe(item.name)}</h3>${item.description ? `<p>${safe(item.description)}</p>` : ''}<div class="store-item-action"><strong>${money(item.price_minor, item.currency)}</strong>${item.status === 'sold_out' ? '<small class="store-item-unavailable">نفدت الكمية</small>' : item.status === 'coming_soon' ? '<small class="store-item-upcoming">يتوفر قريباً</small>' : `<button class="store-add" type="button" data-add-item="${safe(item.id)}">أضف للسلة <span aria-hidden="true">+</span></button>`}</div></div></article>`;
    const categorySections = visibleCategories.map(category => `<section class="store-category" id="category-${safe(category.id)}"><div class="store-section-heading"><div><h2>${safe(category.name)}</h2>${category.description ? `<p>${safe(category.description)}</p>` : ''}</div><a href="#menu-top">للأعلى ↑</a></div><div class="store-items">${category.menuItems.map(item => renderItemCard(item, category)).join('')}</div></section>`).join('');
    const coverStyle = restaurant.cover_url ? '' : 'store-hero-no-cover';
    const phoneLink = restaurant.phone ? `<a href="tel:${safe(restaurant.phone)}"><span aria-hidden="true">☎</span> اتصال</a>` : '';
    const whatsappLink = restaurant.whatsapp ? `<a href="https://wa.me/${safe(restaurant.whatsapp.replace(/\\D/g,''))}" target="_blank" rel="noopener"><span aria-hidden="true">◉</span> واتساب</a>` : '';
    const addressLink = restaurant.address ? `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(restaurant.address)}" target="_blank" rel="noopener">الطريق إلينا</a>` : '';
    root.innerHTML = `<main class="restaurant-site theme-olive-menu" data-template="${activeTemplate}" dir="${restaurant.locale === 'en' ? 'ltr' : 'rtl'}" style="--restaurant-primary:${safeColor(restaurant.brand_primary, '#46583d')};--restaurant-accent:${safeColor(restaurant.brand_accent, '#c5a15b')}">
      <div class="store-brand-strip" id="menu-top"><span class="store-brand-mark">A</span><span><b>AMEER</b><small>RESTAURANTS</small></span><span class="store-brand-spacer"></span><span class="store-brand-tag">مساحة رقمية تليق بمذاقك</span></div>
      <header class="store-hero ${coverStyle}">
        ${restaurant.cover_url ? `<img class="store-hero-image" src="${safe(restaurant.cover_url)}" width="1400" height="620" fetchpriority="high" decoding="async" alt="">` : ''}
        <div class="store-hero-overlay"></div>
        <div class="store-hero-actions">
          <div class="store-hero-buttons"><button class="store-glass-btn" type="button" id="storeHeroCart" aria-label="السلة">🛒<span id="storeHeroCartCount" hidden>0</span></button><button class="store-glass-btn" type="button" id="storeSearchToggle" aria-label="بحث">⌕</button></div>
          <span class="store-hero-pill">قائمة الطعام</span>
        </div>
        <div class="store-hero-copy">${restaurant.logo_url ? `<img class="store-hero-logo" src="${safe(restaurant.logo_url)}" width="70" height="70" decoding="async" alt="">` : ''}<h1>${safe(restaurant.name)}</h1><p>${safe(restaurant.description || 'اكتشفوا أشهى أطباقنا واطلبوا بسهولة')}</p><a href="#menu-categories" class="store-hero-cta">اكتشف تجربة المنيو <span aria-hidden="true">↗</span></a></div>
      </header>
      <div class="store-quick-actions">${phoneLink}${whatsappLink}${addressLink || '<a href="#menu-categories">تصفح القائمة</a>'}</div>
      <div class="store-search-wrap" id="storeSearchWrap" hidden><label class="store-search-label" for="storeSearchInput">ابحث في قائمة الطعام</label><input id="storeSearchInput" type="search" placeholder="مثلاً: برغر، دجاج، عصير..." autocomplete="off" enterkeyhint="search"><p class="store-search-status" id="storeSearchStatus" role="status" aria-live="polite">اكتب اسم الوجبة أو القسم حتى تظهر النتائج.</p></div>
      <div class="store-menu-content" id="menu">
        <section class="store-categories-block" id="menu-categories"><div class="store-main-heading"><div><h2>قائمة الطعام</h2><span></span></div><a href="#all-menu-items">تصفح الأصناف ↓</a></div><div class="store-category-grid">${categoryCards || '<p>قائمة الطعام قيد التجهيز.</p>'}</div></section>
        <div id="all-menu-items">${categorySections}</div><div class="store-load-more-wrap" id="storeLoadMoreWrap" ${data.pagination?.has_more ? "" : "hidden"}><button type="button" id="storeLoadMore" class="store-load-more">تحميل المزيد من الوجبات</button><p id="storeLoadMoreStatus" role="status" aria-live="polite"></p></div>
      </div>
      <footer class="storefront-footer"><b>${safe(restaurant.name)}</b><span>تم إنشاء الموقع بواسطة Ameer Restaurants</span></footer>
      <div class="store-cart-bar"><span>سلتك: <b id="storeCartCount">0</b> وجبة · <strong id="storeCartTotal">${money(0,restaurant.currency)}</strong></span><button id="storeOpenCart" type="button" disabled>عرض السلة وإكمال الطلب</button></div>
      <section class="store-cart-modal" id="storeCartModal" role="dialog" aria-modal="true" aria-labelledby="storeCartTitle" tabindex="-1" hidden><div class="store-cart-card"><button type="button" id="storeCloseCart" class="store-cart-close" aria-label="إغلاق">×</button><h2 id="storeCartTitle">سلة الطلب</h2><div id="storeCartLines"></div><div class="store-cart-total">المجموع: <strong id="storeModalTotal"></strong></div><form id="storeCheckout" autocomplete="off" data-form-type="other"><label>الاسم<input name="customer_name" autocomplete="new-password" readonly data-lpignore="true" required minlength="2" maxlength="100"></label><label>رقم الهاتف<input name="customer_phone" type="tel" autocomplete="new-password" readonly data-lpignore="true" required minlength="5" maxlength="30"></label><label>عنوان التوصيل<textarea name="delivery_address" autocomplete="off" readonly maxlength="500"></textarea></label><label>ملاحظات<textarea name="notes" autocomplete="off" readonly maxlength="1000"></textarea></label><button class="store-checkout-submit" type="submit">تأكيد الطلب وإرساله عبر واتساب</button><button class="store-new-order" id="storeNewOrder" type="button" hidden>بدء طلب جديد ومسح بيانات السابق</button><p class="store-payment-note">الدفع نقداً عند الاستلام — لا يوجد دفع إلكتروني.</p><p id="storeCheckoutResult" role="status"></p></form><small>يُعاد احتساب الأسعار والتوفر من قاعدة بيانات المطعم عند إرسال الطلب.</small></div></section>
    </main>`;


    const itemMap = new Map(items.map(item => [item.id, item]));
    const cart = new Map();
    // Keep each customer's cart and checkout details only in this page session.
    // Never persist them in shared browser storage: another visitor must start empty.
    let pendingOrderKey = null;
    function persistCheckout() {}
    const cartModal = root.querySelector('#storeCartModal');
    const cartLines = root.querySelector('#storeCartLines');
    function cartTotal() {
      return [...cart.entries()].reduce((sum,[id,qty]) => sum + Number(itemMap.get(id)?.price_minor || 0) * qty, 0);
    }
    function renderCart() {
      const count = [...cart.values()].reduce((sum,qty)=>sum+qty,0);
      root.querySelector('#storeCartCount').textContent = String(count);
      const heroCount=root.querySelector('#storeHeroCartCount');heroCount.textContent=String(count);heroCount.hidden=count===0;
      root.querySelector('#storeCartTotal').textContent = money(cartTotal(),restaurant.currency);
      root.querySelector('#storeModalTotal').textContent = money(cartTotal(),restaurant.currency);
      cartLines.innerHTML = [...cart.entries()].map(([id,qty]) => {
        const item=itemMap.get(id);
        return `<article class="store-cart-line"><span><b>${safe(item.name)}</b><small>${money(item.price_minor,item.currency)} × ${qty}</small></span><div><button type="button" data-cart-minus="${safe(id)}">−</button><b>${qty}</b><button type="button" data-cart-plus="${safe(id)}">+</button><button type="button" data-cart-remove="${safe(id)}" aria-label="حذف">×</button></div></article>`;
      }).join('') || '<p>السلة فارغة حالياً.</p>';
      root.querySelector('#storeOpenCart').disabled = count === 0;
    }
    root.addEventListener('click', event => {
      const add=event.target.closest('[data-add-item]');
      if(add){pendingOrderKey=null;const id=add.dataset.addItem;const current=cart.get(id)||0;if(current>=50){add.textContent='الحد الأقصى 50';return;}cart.set(id,current+1);renderCart();persistCheckout();add.textContent='أُضيفت ✓';window.setTimeout(()=>{if(add.isConnected)add.textContent='أضف للسلة +';},900);return;}
      const plus=event.target.closest('[data-cart-plus]');
      const minus=event.target.closest('[data-cart-minus]');
      const remove=event.target.closest('[data-cart-remove]');
      if(plus){pendingOrderKey=null;const id=plus.dataset.cartPlus;const current=cart.get(id)||0;if(current<50)cart.set(id,current+1);renderCart();persistCheckout();}
      if(minus){pendingOrderKey=null;const id=minus.dataset.cartMinus;const next=(cart.get(id)||0)-1;if(next<1)cart.delete(id);else cart.set(id,next);renderCart();persistCheckout();}
      if(remove){pendingOrderKey=null;cart.delete(remove.dataset.cartRemove);renderCart();persistCheckout();}
    });
    let cartOpener = null;
    function openCart(trigger) {
      cartOpener = trigger;
      cartModal.hidden = false;
      root.querySelector('#storeCloseCart').focus();
    }
    function closeCart() {
      cartModal.hidden = true;
      cartOpener?.focus();
    }
    root.querySelector('#storeOpenCart').addEventListener('click',event=>openCart(event.currentTarget));
    root.querySelector('#storeHeroCart').addEventListener('click',event=>{if(cart.size)openCart(event.currentTarget);else root.querySelector('#menu-categories').scrollIntoView({behavior:'smooth'});});
    cartModal.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();closeCart();return;}
      if(event.key!=='Tab')return;
      const focusable=[...cartModal.querySelectorAll('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href]')].filter(element=>element.getClientRects().length);
      if(!focusable.length){event.preventDefault();cartModal.focus();return;}
      const first=focusable[0],last=focusable[focusable.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    });
    root.querySelector('#storeSearchToggle').addEventListener('click',()=>{
      const wrap=root.querySelector('#storeSearchWrap');
      wrap.hidden=!wrap.hidden;
      if(!wrap.hidden) root.querySelector('#storeSearchInput').focus();
      else { root.querySelector('#storeSearchInput').value=''; filterStoreItems(''); }
    });
    function normalizeMenuSearch(value){
      return String(value||'').toLocaleLowerCase().normalize('NFD')
        .replace(/[\u064B-\u065F\u0670\u0640]/g,'')
        .replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ؤ/g,'و').replace(/ئ/g,'ي').replace(/ة/g,'ه')
        .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    }
    function editDistance(a,b){
      if(a===b)return 0;
      if(Math.abs(a.length-b.length)>4)return 5;
      let prev=Array.from({length:b.length+1},(_,i)=>i);
      for(let i=1;i<=a.length;i++){
        const row=[i]; let min=i;
        for(let j=1;j<=b.length;j++){
          row[j]=Math.min(row[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));
          min=Math.min(min,row[j]);
        }
        if(min>4)return 5;
        prev=row;
      }
      return prev[b.length];
    }
    function searchWordMatches(word,text){
      const tokens=text.split(/\s+/).filter(Boolean);
      if(tokens.some(token=>token.includes(word)||word.includes(token)))return true;
      if(word.length<4)return false;
      return tokens.some(token=>editDistance(word,token)<=(word.length>=6?4:word.length>=5?2:1));
    }
    function filterStoreItems(value){
      const raw=String(value||'').trim();
      const words=normalizeMenuSearch(raw).split(/\s+/).filter(Boolean);
      let matches=0,available=0,soldOut=0,comingSoon=0;
      root.querySelectorAll('.store-item[data-store-search]').forEach(card=>{
        const haystack=normalizeMenuSearch(card.dataset.storeSearch);
        const matched=!words.length||words.every(word=>searchWordMatches(word,haystack));
        card.hidden=!matched;
        if(matched){matches++;const state=card.dataset.itemStatus||'available';if(state==='sold_out')soldOut++;else if(state==='coming_soon')comingSoon++;else available++;}
      });
      root.querySelectorAll('.store-category').forEach(section=>{section.hidden=!!words.length&&!section.querySelector('.store-item:not([hidden])');});
      root.querySelectorAll('.store-category-card').forEach(card=>{const target=root.querySelector(card.getAttribute('href'));card.hidden=!!words.length&&(!target||target.hidden);});
      const status=root.querySelector('#storeSearchStatus');
      if(status){
        if(!raw)status.textContent='اكتب اسم الوجبة أو القسم حتى تظهر النتائج.';
        else if(!matches)status.textContent='هذا العنصر غير موجود في قائمة الطعام. جرّب اسماً آخر.';
        else {const parts=['وجدنا '+matches+' نتيجة'];if(available)parts.push(available+' متوفر');if(soldOut)parts.push(soldOut+' نافد حالياً');if(comingSoon)parts.push(comingSoon+' يتوفر قريباً');status.textContent=parts.join(' · ');}
      }
    }
    const loadMoreButton = root.querySelector('#storeLoadMore');
    let nextOffset = data.pagination?.next_offset ?? items.length;
    let hasMoreItems = Boolean(data.pagination?.has_more);
    let loadingMore = false;
    if (loadMoreButton) {
      loadMoreButton.addEventListener('click', async () => {
        if (loadingMore || !hasMoreItems) return;
        loadingMore = true;
        loadMoreButton.disabled = true;
        loadMoreButton.textContent = 'جارٍ تحميل المزيد…';
        const status = root.querySelector('#storeLoadMoreStatus');
        try {
          const page = await getPublicStorefront(client, slug, { preview, offset: nextOffset, limit: 24 });
          if (routeRenderTokens.get(root) !== renderToken) return;
          const categoryById = new Map(categories.map(category => [category.id, category]));
          const sections = root.querySelector('#all-menu-items');
          for (const item of page.items) {
            if (itemMap.has(item.id)) continue;
            const category = categoryById.get(item.category_id);
            if (!category) continue;
            itemMap.set(item.id, item);
            let section = root.querySelector('#category-' + CSS.escape(category.id));
            if (!section) {
              section = document.createElement('section');
              section.className = 'store-category';
              section.id = 'category-' + category.id;
              section.innerHTML = '<div class="store-section-heading"><div><h2></h2></div><a href="#menu-top">للأعلى ↑</a></div><div class="store-items"></div>';
              section.querySelector('h2').textContent = category.name;
              sections.append(section);
              // A category may first appear on a later page; add its jump card then too.
              const card = document.createElement('a');
              card.className = 'store-category-card';
              card.href = '#' + section.id;
              if (item.image_url) {
                const image = document.createElement('img');
                image.loading = 'lazy';
                image.decoding = 'async';
                image.src = item.image_url;
                image.alt = '';
                card.append(image);
              } else {
                const placeholder = document.createElement('span');
                placeholder.className = 'store-category-placeholder';
                placeholder.setAttribute('aria-hidden', 'true');
                placeholder.textContent = '✦';
                card.append(placeholder);
              }
              const shade = document.createElement('span');
              shade.className = 'store-category-shade';
              const frame = document.createElement('span');
              frame.className = 'store-category-frame';
              const title = document.createElement('strong');
              title.textContent = category.name;
              card.append(shade, frame, title);
              root.querySelector('.store-category-grid').append(card);
            }
            section.querySelector('.store-items').insertAdjacentHTML('beforeend', renderItemCard(item, category));
          }
          nextOffset = page.pagination?.next_offset ?? (nextOffset + page.items.length);
          hasMoreItems = Boolean(page.pagination?.has_more);
          root.querySelector('#storeLoadMoreWrap').hidden = !hasMoreItems;
          filterStoreItems(root.querySelector('#storeSearchInput').value);
          if (status) status.textContent = hasMoreItems ? 'تم تحميل دفعة إضافية.' : 'وصلت إلى نهاية قائمة الطعام.';
        } catch (error) {
          if (status) status.textContent = error.message || 'تعذر تحميل المزيد. حاول مرة أخرى.';
        } finally {
          loadingMore = false;
          if (loadMoreButton.isConnected) {
            loadMoreButton.disabled = false;
            loadMoreButton.textContent = 'تحميل المزيد من الوجبات';
          }
        }
      });
    }
    root.querySelector('#storeSearchInput').addEventListener('input',event=>filterStoreItems(event.target.value));
    root.querySelector('#storeSearchInput').addEventListener('keydown',event=>{
      if(event.key!=='Enter')return;
      const first=root.querySelector('.store-item:not([hidden])');
      if(first){event.preventDefault();first.scrollIntoView({behavior:'smooth',block:'center'});}
    });
    root.querySelector('#storeCloseCart').addEventListener('click',closeCart);
    cartModal.addEventListener('click',event=>{if(event.target===cartModal)closeCart();});
    const checkoutForm = root.querySelector('#storeCheckout');
    const newOrderButton = root.querySelector('#storeNewOrder');
    newOrderButton.hidden = true;
    checkoutForm.querySelectorAll('input[name], textarea[name]').forEach(field => {
      field.addEventListener('focus', () => { field.removeAttribute('readonly'); });
    });
    checkoutForm.addEventListener('input',()=>{pendingOrderKey=null;persistCheckout();});
    root.querySelector('#storeCheckout').addEventListener('submit',async event=>{
      event.preventDefault();
      const form=event.currentTarget;
      const button=form.querySelector('button[type=submit]');
      const result=root.querySelector('#storeCheckoutResult');
      if(!cart.size){result.textContent='أضف وجبة واحدة على الأقل.';return;}
      button.disabled=true;result.textContent='جارٍ إرسال طلبك…';
      try{
        const details=Object.fromEntries(new FormData(form));
        const orderItems=[...cart.entries()].map(([id,quantity])=>({menu_item_id:id,quantity}));
        pendingOrderKey ||= crypto.randomUUID();
        persistCheckout();
        const order=await submitGuestOrder(client,{restaurantSlug:slug,...details,items:orderItems,idempotencyKey:pendingOrderKey,preview});
        // Build the WhatsApp receipt from the confirmed server response before clearing the cart.
        const lines=Array.isArray(order.items)&&order.items.length?order.items.map(item=>`• ${item.name} × ${item.quantity} — ${money(item.line_total_minor,order.currency || restaurant.currency)}`).join('\n'):orderItems.map(({menu_item_id,quantity})=>`• ${itemMap.get(menu_item_id)?.name || 'وجبة'} × ${quantity}`).join('\n');
        const total=money(order.total_minor ?? cartTotal(),order.currency || restaurant.currency);
        // The order is safely stored: clear this visitor's cart and personal details.
        // The next visitor (or a fresh visit) must start with a completely empty checkout.
        cart.clear();
        pendingOrderKey = null;
        checkoutForm.reset();
        for (const fieldName of ['customer_name', 'customer_phone', 'delivery_address', 'notes']) {
          const field = checkoutForm.elements.namedItem(fieldName);
          if (field) field.value = '';
        }
        renderCart();
        const message=[
          `طلب جديد من موقع ${restaurant.name}`,
          `رقم الطلب: ${order.order_id}`,
          `الاسم: ${details.customer_name || details.customerName || ''}`,
          `الهاتف: ${details.customer_phone || details.customerPhone || ''}`,
          `العنوان: ${details.delivery_address || details.deliveryAddress || 'غير محدد'}`,
          'تفاصيل الطلب:',
          lines,
          `المجموع: ${total}`,
          'طريقة الدفع: نقداً عند الاستلام'
        ];
        const notes=details.notes || '';
        if(notes) message.push(`ملاحظات: ${notes}`);
        message.push(`رابط الموقع: ${window.location.origin}${window.location.pathname}${window.location.search}`);
        const whatsapp=String(restaurant.whatsapp || '').replace(/\D/g,'');
        if(whatsapp.length>=8 && whatsapp.length<=15){
          result.textContent='تم تسجيل طلبك. جارٍ فتح واتساب لإرساله إلى المطعم…';
          const url=`https://wa.me/${whatsapp}?text=${encodeURIComponent(message.join('\n'))}`;
          window.location.assign(url);
        }else{
          result.textContent=`تم تسجيل طلبك بنجاح. رقم الطلب: ${order.order_id}. المطعم لم يضف رقم واتساب صالحاً بعد؛ تواصل معه هاتفياً.`;
        }
      }catch(error){result.textContent=error.message||'تعذر إرسال الطلب. حاول مرة أخرى.';}
      finally{button.disabled=false;}
    });
    renderCart();
    persistCheckout();
    return true;
  } catch (error) {
    if (routeRenderTokens.get(root) !== renderToken) return true;
    root.innerHTML = '<main dir="rtl" class="storefront-state"><h1>تعذر تحميل الموقع</h1><p>حدث خطأ أثناء تحميل بيانات المطعم. حاول تحديث الصفحة بعد قليل.</p></main>';
    throw error;
  }
}
