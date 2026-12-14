-- Secure guest order submission: only the trusted Edge Function's service role may call these functions.
create table if not exists private.order_rate_limits (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  ip_hash text not null check (length(ip_hash) = 64),
  window_bucket timestamptz not null,
  request_count integer not null default 0 check (request_count between 0 and 5),
  primary key (restaurant_id, ip_hash, window_bucket)
);
create index if not exists order_rate_limits_window_idx on private.order_rate_limits(window_bucket);

create or replace function public.consume_order_rate_limit(
  p_restaurant_id uuid,
  p_ip_hash text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bucket timestamptz;
  v_count integer;
begin
  if p_ip_hash !~ '^[0-9a-f]{64}$' then
    return false;
  end if;
  -- Prune only this restaurant's expired buckets; avoid a global delete on every checkout.
  delete from private.order_rate_limits
  where restaurant_id = p_restaurant_id
    and window_bucket < now() - interval '1 day';
  v_bucket := to_timestamp(floor(extract(epoch from now()) / 600) * 600);
  insert into private.order_rate_limits (restaurant_id, ip_hash, window_bucket, request_count)
  values (p_restaurant_id, p_ip_hash, v_bucket, 1)
  on conflict (restaurant_id, ip_hash, window_bucket)
  do update set request_count = private.order_rate_limits.request_count + 1
  where private.order_rate_limits.request_count < 5
  returning request_count into v_count;
  return found;
end;
$$;
revoke all on function public.consume_order_rate_limit(uuid, text) from public, anon, authenticated;
grant execute on function public.consume_order_rate_limit(uuid, text) to service_role;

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
    'status', 'new'
  );
end;
$$;
revoke all on function public.submit_restaurant_order(text, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.submit_restaurant_order(text, text, text, text, text, jsonb) to service_role;

-- Rate-limit data is never directly exposed to browser roles.
revoke all on private.order_rate_limits from public, anon, authenticated;
