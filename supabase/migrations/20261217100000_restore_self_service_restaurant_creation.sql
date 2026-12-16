-- Restore self-service restaurant creation while preserving tenant ownership and draft-first publishing.
-- The existing restaurants_start_free_trial trigger assigns the automatic 7-day Basic trial.
create or replace function public.create_restaurant_from_approved_application(
  p_name text,
  p_slug text,
  p_description text,
  p_currency text,
  p_brand_primary text,
  p_brand_accent text,
  p_locale text,
  p_phone text,
  p_whatsapp text,
  p_address text
)
returns public.restaurants
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_restaurant public.restaurants;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_name is null or length(trim(p_name)) not between 2 and 100 then raise exception 'اسم المطعم غير صالح'; end if;
  if p_slug is null or length(p_slug) not between 3 and 60 or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then raise exception 'رابط المطعم غير صالح'; end if;
  if p_slug in ('admin','api','auth','dashboard','login','signup','www','support','help') then raise exception 'رابط المطعم محجوز'; end if;
  if p_description is null or length(p_description) > 1000 then raise exception 'وصف المطعم طويل أكثر من اللازم'; end if;
  if p_currency is null or p_currency not in ('IQD','USD','SAR','AED','KWD','EUR') then raise exception 'عملة المطعم غير مدعومة'; end if;
  if p_brand_primary is null or p_brand_primary !~ '^#[0-9A-Fa-f]{6}$'
     or p_brand_accent is null or p_brand_accent !~ '^#[0-9A-Fa-f]{6}$' then
    raise exception 'ألوان الهوية غير صالحة';
  end if;
  if p_locale is null or p_locale not in ('ar','en') then raise exception 'لغة المطعم غير مدعومة'; end if;
  if p_phone is not null and (length(p_phone) > 30
     or length(regexp_replace(p_phone, '[^0-9]', '', 'g')) not between 5 and 20
     or p_phone !~ '^[+0-9(). -]+$') then raise exception 'رقم الهاتف غير صالح'; end if;
  if p_whatsapp is not null and (length(p_whatsapp) > 30
     or length(regexp_replace(p_whatsapp, '[^0-9]', '', 'g')) not between 8 and 15
     or p_whatsapp !~ '^[+0-9(). -]+$') then raise exception 'رقم واتساب غير صالح'; end if;
  if p_address is not null and length(p_address) > 250 then raise exception 'عنوان المطعم طويل أكثر من اللازم'; end if;

  insert into public.restaurants(
    owner_user_id, name, slug, description, template, currency, locale,
    brand_primary, brand_accent, phone, whatsapp, address, status
  ) values (
    v_user_id, trim(p_name), p_slug, p_description, 'signature', p_currency, p_locale,
    p_brand_primary, p_brand_accent, nullif(trim(coalesce(p_phone,'')), ''),
    nullif(trim(coalesce(p_whatsapp,'')), ''), nullif(trim(coalesce(p_address,'')), ''), 'draft'
  ) returning * into v_restaurant;

  return v_restaurant;
end;
$$;

revoke all on function public.create_restaurant_from_approved_application(text,text,text,text,text,text,text,text,text,text) from public, anon;
grant execute on function public.create_restaurant_from_approved_application(text,text,text,text,text,text,text,text,text,text) to authenticated;
