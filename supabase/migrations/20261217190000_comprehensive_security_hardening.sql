-- Comprehensive security repair bundle for the active development line.
-- This migration is intentionally additive/idempotent and must be applied only after review.

-- Reassert the approved-application gate on the live function definition.
-- This also consumes the approval in the same transaction as tenant creation.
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
  v_application public.restaurant_applications;
  v_restaurant public.restaurants;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;

  select * into v_application
  from public.restaurant_applications a
  where a.owner_user_id = v_user_id and a.status = 'approved'
  order by a.reviewed_at desc nulls last, a.created_at desc
  limit 1
  for update;

  if not found then
    raise exception 'يجب تقديم طلب إثبات نشاط مطعم والحصول على موافقة الإدارة أولاً';
  end if;
  if p_name is null or length(trim(p_name)) not between 2 and 100 then raise exception 'اسم المطعم غير صالح'; end if;
  if lower(trim(p_name)) <> lower(trim(v_application.business_name)) then
    raise exception 'اسم الموقع يجب أن يطابق اسم النشاط الذي تمت الموافقة عليه';
  end if;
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

  update public.restaurant_applications
  set status = 'used', used_at = now(), updated_at = now()
  where id = v_application.id and status = 'approved';

  if not found then
    raise exception 'تعذر استهلاك موافقة المطعم؛ أعد المحاولة';
  end if;
  return v_restaurant;
end;
$$;
revoke all on function public.create_restaurant_from_approved_application(text,text,text,text,text,text,text,text,text,text) from public, anon;
grant execute on function public.create_restaurant_from_approved_application(text,text,text,text,text,text,text,text,text,text) to authenticated;

-- Cover the reviewed_by foreign key and avoid an unindexed reviewer lookup.
create index if not exists restaurant_applications_reviewed_by_idx
  on public.restaurant_applications(reviewed_by);

-- Explicitly reject NULL/non-array order item payloads before any delete/loop.
create or replace function public.owner_edit_restaurant_order(
  p_restaurant_id uuid,
  p_order_id uuid,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_item jsonb;
  v_menu_item public.menu_items%rowtype;
  v_quantity integer;
  v_subtotal bigint := 0;
  v_count integer := 0;
begin
  if auth.uid() is null or not public.has_restaurant_role(
    p_restaurant_id,
    array['owner','manager']::public.restaurant_member_role[]
  ) then
    raise exception 'Restaurant owner or manager access required' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception 'Order must contain between 1 and 50 items' using errcode = '22023';
  end if;

  select * into v_order from public.orders
   where id = p_order_id and restaurant_id = p_restaurant_id
   for update;
  if not found then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if v_order.status in ('completed','cancelled') then
    raise exception 'Completed or cancelled orders cannot be edited' using errcode = 'check_violation';
  end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(v_item) is distinct from 'object'
      or nullif(v_item->>'menu_item_id', '') is null
      or (v_item->>'menu_item_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}
      raise exception 'Invalid order item' using errcode = '22023';
    end if;
    v_quantity := (v_item->>'quantity')::integer;
    if v_quantity < 1 or v_quantity > 50 then
      raise exception 'Quantity must be between 1 and 50' using errcode = '22023';
    end if;
    select * into v_menu_item from public.menu_items
      where id = (v_item->>'menu_item_id')::uuid
        and restaurant_id = p_restaurant_id
        and status in ('available','sold_out')
      for share;
    if not found then raise exception 'A selected menu item is unavailable' using errcode = '22023'; end if;
    v_subtotal := v_subtotal + v_menu_item.price_minor * v_quantity;
    v_count := v_count + 1;
  end loop;

  delete from public.order_items where order_id = p_order_id;
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_quantity := (v_item->>'quantity')::integer;
    select * into v_menu_item from public.menu_items
      where id = (v_item->>'menu_item_id')::uuid
        and restaurant_id = p_restaurant_id
        and status in ('available','sold_out');
    insert into public.order_items(order_id, menu_item_id, item_name_snapshot, unit_price_minor, quantity, line_total_minor)
    values (p_order_id, v_menu_item.id, v_menu_item.name, v_menu_item.price_minor, v_quantity, v_menu_item.price_minor * v_quantity);
  end loop;

  perform pg_catalog.set_config('app.allow_order_edit', 'on', true);
  update public.orders
     set subtotal_minor = v_subtotal,
         total_minor = v_subtotal + delivery_fee_minor
   where id = p_order_id and restaurant_id = p_restaurant_id;

  select * into v_order from public.orders where id = p_order_id;
  return jsonb_build_object(
    'order', to_jsonb(v_order),
    'order_items', coalesce((select jsonb_agg(to_jsonb(oi) order by oi.id) from public.order_items oi where oi.order_id = p_order_id), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.owner_edit_restaurant_order(uuid, uuid, jsonb) from public, anon;
grant execute on function public.owner_edit_restaurant_order(uuid, uuid, jsonb) to authenticated;

comment on function public.owner_edit_restaurant_order(uuid, uuid, jsonb) is
  'Owner/manager-only atomic order correction. Rejects null/empty item payloads; prices and names are loaded server-side and totals are recalculated.';

      or coalesce((v_item->>'quantity') !~ '^[0-9]{1,2}
      raise exception 'Invalid order item' using errcode = '22023';
    end if;
    v_quantity := (v_item->>'quantity')::integer;
    if v_quantity < 1 or v_quantity > 50 then
      raise exception 'Quantity must be between 1 and 50' using errcode = '22023';
    end if;
    select * into v_menu_item from public.menu_items
      where id = (v_item->>'menu_item_id')::uuid
        and restaurant_id = p_restaurant_id
        and status in ('available','sold_out')
      for share;
    if not found then raise exception 'A selected menu item is unavailable' using errcode = '22023'; end if;
    v_subtotal := v_subtotal + v_menu_item.price_minor * v_quantity;
    v_count := v_count + 1;
  end loop;

  delete from public.order_items where order_id = p_order_id;
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_quantity := (v_item->>'quantity')::integer;
    select * into v_menu_item from public.menu_items
      where id = (v_item->>'menu_item_id')::uuid
        and restaurant_id = p_restaurant_id
        and status in ('available','sold_out');
    insert into public.order_items(order_id, menu_item_id, item_name_snapshot, unit_price_minor, quantity, line_total_minor)
    values (p_order_id, v_menu_item.id, v_menu_item.name, v_menu_item.price_minor, v_quantity, v_menu_item.price_minor * v_quantity);
  end loop;

  perform pg_catalog.set_config('app.allow_order_edit', 'on', true);
  update public.orders
     set subtotal_minor = v_subtotal,
         total_minor = v_subtotal + delivery_fee_minor
   where id = p_order_id and restaurant_id = p_restaurant_id;

  select * into v_order from public.orders where id = p_order_id;
  return jsonb_build_object(
    'order', to_jsonb(v_order),
    'order_items', coalesce((select jsonb_agg(to_jsonb(oi) order by oi.id) from public.order_items oi where oi.order_id = p_order_id), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.owner_edit_restaurant_order(uuid, uuid, jsonb) from public, anon;
grant execute on function public.owner_edit_restaurant_order(uuid, uuid, jsonb) to authenticated;

comment on function public.owner_edit_restaurant_order(uuid, uuid, jsonb) is
  'Owner/manager-only atomic order correction. Rejects null/empty item payloads; prices and names are loaded server-side and totals are recalculated.';
, true) then
      raise exception 'Invalid order item' using errcode = '22023';
    end if;
    v_quantity := (v_item->>'quantity')::integer;
    if v_quantity < 1 or v_quantity > 50 then
      raise exception 'Quantity must be between 1 and 50' using errcode = '22023';
    end if;
    select * into v_menu_item from public.menu_items
      where id = (v_item->>'menu_item_id')::uuid
        and restaurant_id = p_restaurant_id
        and status in ('available','sold_out')
      for share;
    if not found then raise exception 'A selected menu item is unavailable' using errcode = '22023'; end if;
    v_subtotal := v_subtotal + v_menu_item.price_minor * v_quantity;
    v_count := v_count + 1;
  end loop;

  delete from public.order_items where order_id = p_order_id;
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_quantity := (v_item->>'quantity')::integer;
    select * into v_menu_item from public.menu_items
      where id = (v_item->>'menu_item_id')::uuid
        and restaurant_id = p_restaurant_id
        and status in ('available','sold_out');
    insert into public.order_items(order_id, menu_item_id, item_name_snapshot, unit_price_minor, quantity, line_total_minor)
    values (p_order_id, v_menu_item.id, v_menu_item.name, v_menu_item.price_minor, v_quantity, v_menu_item.price_minor * v_quantity);
  end loop;

  perform pg_catalog.set_config('app.allow_order_edit', 'on', true);
  update public.orders
     set subtotal_minor = v_subtotal,
         total_minor = v_subtotal + delivery_fee_minor
   where id = p_order_id and restaurant_id = p_restaurant_id;

  select * into v_order from public.orders where id = p_order_id;
  return jsonb_build_object(
    'order', to_jsonb(v_order),
    'order_items', coalesce((select jsonb_agg(to_jsonb(oi) order by oi.id) from public.order_items oi where oi.order_id = p_order_id), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.owner_edit_restaurant_order(uuid, uuid, jsonb) from public, anon;
grant execute on function public.owner_edit_restaurant_order(uuid, uuid, jsonb) to authenticated;

comment on function public.owner_edit_restaurant_order(uuid, uuid, jsonb) is
  'Owner/manager-only atomic order correction. Rejects null/empty item payloads; prices and names are loaded server-side and totals are recalculated.';
