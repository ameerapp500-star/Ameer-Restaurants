-- Return authoritative server-priced item snapshots for the WhatsApp handoff.
-- This prevents stale storefront prices from appearing in the customer confirmation.
create or replace function public.submit_restaurant_order(
  p_restaurant_slug text,
  p_customer_name text,
  p_customer_phone text,
  p_delivery_address text,
  p_notes text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_restaurant public.restaurants%rowtype;
  v_item jsonb;
  v_menu_item public.menu_items%rowtype;
  v_order_id uuid;
  v_subtotal numeric := 0;
  v_line_total numeric;
  v_quantity integer;
  v_item_count integer;
  v_distinct_count integer;
  v_order_items jsonb := '[]'::jsonb;
begin
  if p_restaurant_slug is null or p_restaurant_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'Invalid restaurant link';
  end if;
  if p_customer_name is null or length(trim(p_customer_name)) not between 2 and 100 then
    raise exception 'Customer name must be between 2 and 100 characters';
  end if;
  if p_customer_phone is null or length(trim(p_customer_phone)) not between 5 and 30 then
    raise exception 'A valid customer phone is required';
  end if;
  if p_delivery_address is null or length(p_delivery_address) > 500 then
    raise exception 'Invalid delivery address';
  end if;
  if p_notes is null or length(p_notes) > 1000 then
    raise exception 'Invalid order notes';
  end if;
  if p_items is null or jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Order items must be an array';
  end if;
  v_item_count := jsonb_array_length(p_items);
  if v_item_count < 1 or v_item_count > 50 then
    raise exception 'An order must contain between 1 and 50 different items';
  end if;
  select count(distinct (x->>'menu_item_id')::uuid) into v_distinct_count
  from jsonb_array_elements(p_items) x;
  if v_distinct_count <> v_item_count then
    raise exception 'Duplicate order items are not allowed';
  end if;

  select * into v_restaurant
  from public.restaurants
  where slug = p_restaurant_slug and status = 'published'
  for share;
  if not found then
    raise exception 'Restaurant is not available';
  end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(v_item) <> 'object'
       or coalesce(v_item->>'menu_item_id','') = ''
       or coalesce(v_item->>'quantity','') !~ '^[0-9]+$' then
      raise exception 'Invalid order item';
    end if;
    v_quantity := (v_item->>'quantity')::integer;
    if v_quantity < 1 or v_quantity > 50 then
      raise exception 'Item quantity must be between 1 and 50';
    end if;
    select * into v_menu_item
    from public.menu_items
    where id = (v_item->>'menu_item_id')::uuid
      and restaurant_id = v_restaurant.id
      and status = 'available'
      and currency = v_restaurant.currency
    for share;
    if not found then
      raise exception 'An item is unavailable or does not belong to this restaurant';
    end if;
    v_line_total := v_menu_item.price_minor::numeric * v_quantity;
    if v_line_total > 9223372036854775807 then
      raise exception 'Order amount is too large';
    end if;
    v_subtotal := v_subtotal + v_line_total;
    v_order_items := v_order_items || jsonb_build_array(jsonb_build_object(
      'menu_item_id', v_menu_item.id,
      'name', v_menu_item.name,
      'unit_price_minor', v_menu_item.price_minor,
      'quantity', v_quantity,
      'line_total_minor', v_line_total
    ));
    if v_subtotal > 9223372036854775807 then
      raise exception 'Order amount is too large';
    end if;
  end loop;

  insert into public.orders (
    restaurant_id, customer_name, customer_phone, delivery_address, notes,
    status, currency, subtotal_minor, delivery_fee_minor, total_minor
  ) values (
    v_restaurant.id, trim(p_customer_name), trim(p_customer_phone),
    trim(p_delivery_address), trim(p_notes), 'new', v_restaurant.currency,
    v_subtotal::bigint, 0, v_subtotal::bigint
  ) returning id into v_order_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_quantity := (v_item->>'quantity')::integer;
    select * into v_menu_item
    from public.menu_items
    where id = (v_item->>'menu_item_id')::uuid
      and restaurant_id = v_restaurant.id
      and status = 'available'
      and currency = v_restaurant.currency;
    insert into public.order_items (
      order_id, menu_item_id, item_name_snapshot, unit_price_minor, quantity, line_total_minor
    ) values (
      v_order_id, v_menu_item.id, v_menu_item.name, v_menu_item.price_minor,
      v_quantity, (v_menu_item.price_minor::numeric * v_quantity)::bigint
    );
  end loop;

  return jsonb_build_object(
    'order_id', v_order_id,
    'restaurant_name', v_restaurant.name,
    'currency', v_restaurant.currency,
    'subtotal_minor', v_subtotal::bigint,
    'total_minor', v_subtotal::bigint,
    'items', v_order_items,
    'status', 'new'
  );
end;
$$;
revoke all on function public.submit_restaurant_order(text, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.submit_restaurant_order(text, text, text, text, text, jsonb) to service_role;
