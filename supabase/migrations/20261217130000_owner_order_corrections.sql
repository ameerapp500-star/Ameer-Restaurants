-- Allow restaurant owners/managers to safely correct an order's item list.
-- All prices and names are re-read from this restaurant's menu; clients cannot set totals.
create or replace function private.protect_order_updates()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.role() = 'authenticated' then
    if not public.has_restaurant_role(
      old.restaurant_id,
      array['owner','manager']::public.restaurant_member_role[]
    ) then
      raise exception 'Only restaurant owners and managers may update orders'
        using errcode = '42501';
    end if;

    if current_setting('app.allow_order_edit', true) = 'on' then
      return new;
    end if;

    if row(
      new.id, new.restaurant_id, new.customer_user_id, new.customer_name,
      new.customer_phone, new.delivery_address, new.notes, new.currency,
      new.subtotal_minor, new.delivery_fee_minor, new.total_minor,
      new.created_at, new.idempotency_key, new.request_fingerprint
    ) is distinct from row(
      old.id, old.restaurant_id, old.customer_user_id, old.customer_name,
      old.customer_phone, old.delivery_address, old.notes, old.currency,
      old.subtotal_minor, old.delivery_fee_minor, old.total_minor,
      old.created_at, old.idempotency_key, old.request_fingerprint
    ) then
      raise exception 'Order updates may change status only'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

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
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception 'Order must contain between 1 and 50 items' using errcode = '22023';
  end if;

  select * into v_order from public.orders
   where id = p_order_id and restaurant_id = p_restaurant_id
   for update;
  if not found then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if v_order.status in ('completed','cancelled') then
    raise exception 'Completed or cancelled orders cannot be edited' using errcode = 'check_violation';
  end if;

  delete from public.order_items where order_id = p_order_id;
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(v_item) <> 'object'
      or (v_item->>'menu_item_id') is null
      or (v_item->>'quantity') !~ '^[0-9]{1,2}$' then
      raise exception 'Invalid order item' using errcode = '22023';
    end if;
    v_quantity := (v_item->>'quantity')::integer;
    if v_quantity < 1 or v_quantity > 50 then
      raise exception 'Quantity must be between 1 and 50' using errcode = '22023';
    end if;
    select * into v_menu_item from public.menu_items
      where id = (v_item->>'menu_item_id')::uuid
        and restaurant_id = p_restaurant_id
        and status in ('available','sold_out');
    if not found then raise exception 'A selected menu item is unavailable' using errcode = '22023'; end if;
    insert into public.order_items(order_id, menu_item_id, item_name_snapshot, unit_price_minor, quantity, line_total_minor)
    values (p_order_id, v_menu_item.id, v_menu_item.name, v_menu_item.price_minor, v_quantity, v_menu_item.price_minor * v_quantity);
    v_subtotal := v_subtotal + v_menu_item.price_minor * v_quantity;
    v_count := v_count + 1;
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
  'Owner/manager-only atomic order correction. Menu prices and names are loaded server-side and totals are recalculated.';
