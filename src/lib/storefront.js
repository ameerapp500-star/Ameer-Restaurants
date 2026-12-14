import './storefront.css';
import { getRestaurantSlugFromPath } from './tenant.js';
import { getPublicStorefront } from './restaurant-service.js';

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
    const money = (value, currency) => { const locale = restaurant.locale === 'en' ? 'en' : 'ar-IQ'; const formatter = new Intl.NumberFormat(locale, { style: 'currency', currency }); const digits = formatter.resolvedOptions().maximumFractionDigits; return formatter.format(Number(value || 0) / (10 ** digits)); };
    const categorySections = categories.map(category => {
      const categoryItems = items.filter(item => item.category_id === category.id);
      if (!categoryItems.length) return '';
      return `<section class="store-category"><h2>${safe(category.name)}</h2><p>${safe(category.description)}</p><div class="store-items">${categoryItems.map(item => `<article class="store-item">${item.image_url ? `<img loading="lazy" src="${safe(item.image_url)}" alt="${safe(item.name)}">` : ''}<div><h3>${safe(item.name)}</h3><p>${safe(item.description)}</p><strong>${money(item.price_minor, item.currency)}</strong>${item.status === 'sold_out' ? '<small>نفدت الكمية</small>' : ''}</div></article>`).join('')}</div></section>`;
    }).join('');
    root.innerHTML = `<main class="restaurant-site theme-${safe(restaurant.template)}" dir="${restaurant.locale === 'en' ? 'ltr' : 'rtl'}" style="--restaurant-primary:${safe(restaurant.brand_primary)};--restaurant-accent:${safe(restaurant.brand_accent)}"><header class="restaurant-header">${restaurant.logo_url ? `<img src="${safe(restaurant.logo_url)}" alt="">` : ''}<div><h1>${safe(restaurant.name)}</h1><p>${safe(restaurant.description)}</p></div></header>${restaurant.cover_url ? `<img class="restaurant-cover" src="${safe(restaurant.cover_url)}" alt="">` : ''}<nav class="restaurant-nav"><a href="#menu">القائمة</a>${restaurant.phone ? `<a href="tel:${safe(restaurant.phone)}">اتصل بنا</a>` : ''}${restaurant.whatsapp ? `<a href="https://wa.me/${safe(restaurant.whatsapp.replace(/\\D/g,''))}" target="_blank" rel="noopener">واتساب</a>` : ''}</nav><div id="menu" class="restaurant-menu">${categorySections || '<p>قائمة الطعام قيد التجهيز.</p>'}</div><footer>Powered by Ameer Restaurants</footer></main>`;
    return true;
  } catch (error) {
    root.innerHTML = `<main dir="rtl" class="storefront-state"><h1>تعذر تحميل الموقع</h1><p>${String(error.message || 'حدث خطأ غير متوقع.')}</p></main>`;
    throw error;
  }
}
