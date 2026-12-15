import './storefront.css';
import { getRestaurantSlugFromPath } from './tenant.js';
import { getPublicStorefront } from './restaurant-service.js';
import { submitGuestOrder } from './order-service.js';

export async function renderRestaurantRoute({ client, root = document.querySelector('#app'), pathname = window.location.pathname }) {
  const slug = getRestaurantSlugFromPath(pathname);
  if (!slug) return false;
  if (!root) throw new Error('لم يتم العثور على مساحة عرض الموقع.');
  root.innerHTML = '<main dir="rtl" class="storefront-state"><p>جاري تحميل موقع المطعم…</p></main>';
  try {
    const data = await getPublicStorefront(client, slug);
    if (!data) {
      root.innerHTML = '<main dir="rtl" class="storefront-state"><h1>الموقع غير متاح</h1><p>تأكد من الرابط أو تواصل مع المطعم.</p></main>';
      return true;
    }
    const { restaurant, categories, items } = data;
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
    const categorySections = visibleCategories.map(category => {
      return `<section class="store-category" id="category-${safe(category.id)}"><h2>${safe(category.name)}</h2>${category.description ? `<p>${safe(category.description)}</p>` : ''}<div class="store-items">${category.menuItems.map(item => `<article class="store-item">${item.image_url ? `<img loading="lazy" decoding="async" width="108" height="108" src="${safe(item.image_url)}" alt="${safe(item.name)}">` : '<div class="store-item-image-placeholder" aria-hidden="true">✦</div>'}<div class="store-item-info"><h3>${safe(item.name)}</h3>${item.description ? `<p>${safe(item.description)}</p>` : ''}<div class="store-item-action"><strong>${money(item.price_minor, item.currency)}</strong>${item.status === 'sold_out' ? '<small>نفدت الكمية</small>' : `<button class="store-add" type="button" data-add-item="${safe(item.id)}">أضف للسلة <span aria-hidden="true">+</span></button>`}</div></div></article>`).join('')}</div></section>`;
    }).join('');
    const categoryNavigation = visibleCategories.length > 1
      ? `<nav class="store-category-nav" aria-label="أقسام قائمة الطعام">${visibleCategories.map(category => `<a href="#category-${safe(category.id)}">${safe(category.name)}</a>`).join('')}</nav>`
      : '';
    const safeColor = (value, fallback) => /^#[0-9a-fA-F]{6}$/.test(String(value || '')) ? value : fallback;
    root.innerHTML = `<main class="restaurant-site theme-signature" dir="${restaurant.locale === 'en' ? 'ltr' : 'rtl'}" style="--restaurant-primary:${safeColor(restaurant.brand_primary, '#24211c')};--restaurant-accent:${safeColor(restaurant.brand_accent, '#c7a36b')}"><header class="restaurant-header">${restaurant.logo_url ? `<img src="${safe(restaurant.logo_url)}" width="64" height="64" decoding="async" alt="">` : ''}<div><h1>${safe(restaurant.name)}</h1><p>${safe(restaurant.description)}</p></div></header>${restaurant.cover_url ? `<img class="restaurant-cover" width="1100" height="413" fetchpriority="high" decoding="async" src="${safe(restaurant.cover_url)}" alt="">` : ''}<nav class="restaurant-nav"><a href="#menu">القائمة</a>${restaurant.phone ? `<a href="tel:${safe(restaurant.phone)}">اتصل بنا</a>` : ''}${restaurant.whatsapp ? `<a href="https://wa.me/${safe(restaurant.whatsapp.replace(/\D/g,''))}" target="_blank" rel="noopener">واتساب</a>` : ''}</nav><div id="menu" class="restaurant-menu">${categoryNavigation}${categorySections || '<p>قائمة الطعام قيد التجهيز.</p>'}</div><footer>Powered by Ameer Restaurants</footer><div class="store-cart-bar"><span>سلتك: <b id="storeCartCount">0</b> وجبة · <strong id="storeCartTotal">${money(0,restaurant.currency)}</strong></span><button id="storeOpenCart" type="button">عرض السلة وإكمال الطلب</button></div><section class="store-cart-modal" id="storeCartModal" hidden><div class="store-cart-card"><button type="button" id="storeCloseCart" class="store-cart-close" aria-label="إغلاق">×</button><h2>سلة الطلب</h2><div id="storeCartLines"></div><div class="store-cart-total">المجموع: <strong id="storeModalTotal"></strong></div><form id="storeCheckout"><label>الاسم<input name="customer_name" required minlength="2" maxlength="100"></label><label>رقم الهاتف<input name="customer_phone" required minlength="5" maxlength="30" type="tel"></label><label>عنوان التوصيل<textarea name="delivery_address" maxlength="500"></textarea></label><label>ملاحظات<textarea name="notes" maxlength="1000"></textarea></label><button class="store-checkout-submit" type="submit">تأكيد الطلب وإرساله عبر واتساب</button><p class="store-payment-note">الدفع نقداً عند الاستلام — لا يوجد دفع إلكتروني.</p><p id="storeCheckoutResult" role="status"></p></form><small>يُعاد احتساب الأسعار والتوفر من قاعدة بيانات المطعم عند إرسال الطلب.</small></div></section></main>`;

    const itemMap = new Map(items.map(item => [item.id, item]));
    const cart = new Map();
    let pendingOrderKey = null;
    const cartModal = root.querySelector('#storeCartModal');
    const cartLines = root.querySelector('#storeCartLines');
    function cartTotal() {
      return [...cart.entries()].reduce((sum,[id,qty]) => sum + Number(itemMap.get(id)?.price_minor || 0) * qty, 0);
    }
    function renderCart() {
      const count = [...cart.values()].reduce((sum,qty)=>sum+qty,0);
      root.querySelector('#storeCartCount').textContent = String(count);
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
      if(add){pendingOrderKey=null;const id=add.dataset.addItem;const current=cart.get(id)||0;if(current>=50){add.textContent='الحد الأقصى 50';return;}cart.set(id,current+1);renderCart();add.textContent='أُضيفت ✓';window.setTimeout(()=>{if(add.isConnected)add.textContent='أضف للسلة +';},900);return;}
      const plus=event.target.closest('[data-cart-plus]');
      const minus=event.target.closest('[data-cart-minus]');
      const remove=event.target.closest('[data-cart-remove]');
      if(plus){pendingOrderKey=null;const id=plus.dataset.cartPlus;const current=cart.get(id)||0;if(current<50)cart.set(id,current+1);renderCart();}
      if(minus){pendingOrderKey=null;const id=minus.dataset.cartMinus;const next=(cart.get(id)||0)-1;if(next<1)cart.delete(id);else cart.set(id,next);renderCart();}
      if(remove){pendingOrderKey=null;cart.delete(remove.dataset.cartRemove);renderCart();}
    });
    root.querySelector('#storeOpenCart').addEventListener('click',()=>{cartModal.hidden=false;});
    root.querySelector('#storeCloseCart').addEventListener('click',()=>{cartModal.hidden=true;});
    cartModal.addEventListener('click',event=>{if(event.target===cartModal)cartModal.hidden=true;});
    root.querySelector('#storeCheckout').addEventListener('input',()=>{pendingOrderKey=null;});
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
        const order=await submitGuestOrder(client,{restaurantSlug:slug,...details,items:orderItems,idempotencyKey:pendingOrderKey});
        pendingOrderKey=null;
        const lines=Array.isArray(order.items)&&order.items.length?order.items.map(item=>`• ${item.name} × ${item.quantity} — ${money(item.line_total_minor,order.currency || restaurant.currency)}`).join('\n'):orderItems.map(({menu_item_id,quantity})=>`• ${itemMap.get(menu_item_id)?.name || 'وجبة'} × ${quantity}`).join('\n');
        const total=money(order.total_minor ?? cartTotal(),order.currency || restaurant.currency);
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
        cart.clear();renderCart();form.reset();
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
    return true;
  } catch (error) {
    root.innerHTML = '<main dir="rtl" class="storefront-state"><h1>تعذر تحميل الموقع</h1><p>حدث خطأ أثناء تحميل بيانات المطعم. حاول تحديث الصفحة بعد قليل.</p></main>';
    throw error;
  }
}
