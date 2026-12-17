-- Reject malformed payloads and validate/lock every menu row before replacing order items.
-- This forward-only migration also protects existing installations of the original RPC.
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
  v_subtotal numeric := 0;
begin
  if auth.uid() is null or not public.has_restaurant_role(
    p_restaurant_id,
    array['owner','manager']::public.restaurant_member_role[]
  ) then
    raise exception 'Restaurant owner or manager access required' using errcode = '42501';
  end if;

  if p_items is null or jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Order must contain between 1 and 50 items' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception 'Order must contain between 1 and 50 items' using errcode = '22023';
  end if;

  select * into v_order from public.orders
   where id = p_order_id and restaurant_id = p_restaurant_id
   for update;
  if not found then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if v_order.status in ('completed','cancelled') then
    raise exception 'Completed or cancelled orders cannot be edited' using errcode = 'check_violation';
  end if;

  -- Validate every item and lock its menu row before deleting existing order items.
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(v_item) is distinct from 'object'
      or coalesce(v_item->>'menu_item_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      or coalesce(v_item->>'quantity', '') !~ '^[0-9]{1,2}$' then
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

    if v_menu_item.price_minor::numeric * v_quantity > 9223372036854775807 then
      raise exception 'Order item amount is too large' using errcode = '22003';
    end if;
    v_subtotal := v_subtotal + v_menu_item.price_minor::numeric * v_quantity;
    if v_subtotal > 9223372036854775807 then
      raise exception 'Order subtotal is too large' using errcode = '22003';
    end if;
  end loop;

  delete from public.order_items where order_id = p_order_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_quantity := (v_item->>'quantity')::integer;
    select * into v_menu_item from public.menu_items
      where id = (v_item->>'menu_item_id')::uuid
        and restaurant_id = p_restaurant_id
        and status in ('available','sold_out');
    if not found then raise exception 'A selected menu item is unavailable' using errcode = '22023'; end if;

    insert into public.order_items(order_id, menu_item_id, item_name_snapshot, unit_price_minor, quantity, line_total_minor)
    values (p_order_id, v_menu_item.id, v_menu_item.name, v_menu_item.price_minor, v_quantity, (v_menu_item.price_minor::numeric * v_quantity)::bigint);
  end loop;

  if v_subtotal + v_order.delivery_fee_minor::numeric > 9223372036854775807 then
    raise exception 'Order total is too large' using errcode = '22003';
  end if;

  perform pg_catalog.set_config('app.allow_order_edit', 'on', true);
  update public.orders
     set subtotal_minor = v_subtotal::bigint,
         total_minor = (v_subtotal + delivery_fee_minor)::bigint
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
  'Owner/manager-only atomic order correction. Validates all items before replacing rows; prices and names are loaded server-side and totals are recalculated.';
