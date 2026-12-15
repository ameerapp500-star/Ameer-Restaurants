const RESERVED_SLUGS = new Set(['admin','api','auth','dashboard','login','signup','www','support','help']);
export function normalizeRestaurantSlug(value) {
 return String(value ?? '').normalize('NFKD').toLowerCase().trim().replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60);
}
export function validateRestaurantSlug(value) {
 const slug=normalizeRestaurantSlug(value);
 if(slug.length<3) return {valid:false,slug,reason:'يجب أن يتكون الرابط من 3 أحرف على الأقل.'};
 if(RESERVED_SLUGS.has(slug)) return {valid:false,slug,reason:'هذا الاسم محجوز للنظام.'};
 return {valid:true,slug,reason:''};
}
export function getRestaurantSlugFromPath(pathname=window.location.pathname) {
 const parts=pathname.split('/').filter(Boolean);
 if(parts[0]!=='r'||!parts[1]) return null;
 try { return normalizeRestaurantSlug(decodeURIComponent(parts[1])); }
 catch { return null; }
}
