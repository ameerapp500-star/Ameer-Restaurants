-- Bounded storefront pagination smoke test; runs only on disposable PostgreSQL.
do $$
declare
  v_restaurant uuid;
  v_category uuid;
  v_page1 uuid[];
  v_page2 uuid[];
  v_page3 uuid[];
  v_count integer;
  v_has_more boolean;
begin
  select id into v_restaurant from public.restaurants where slug = 'full-chain-test-restaurant';
  select id into v_category from public.menu_categories where restaurant_id = v_restaurant order by sort_order, id limit 1;
  if v_restaurant is null or v_category is null then
    raise exception 'Pagination smoke fixture restaurant/category is missing';
  end if;

  insert into public.menu_items (restaurant_id, category_id, name, price_minor, currency, status, sort_order)
  select v_restaurant, v_category, 'Pagination fixture ' || g, 1000 + g, 'IQD', 'available', g
  from generate_series(1, 61) as g;

  select array_agg(id order by sort_order, id) into v_page1
  from (select id, sort_order from public.menu_items
        where restaurant_id = v_restaurant and status <> 'hidden' and name like 'Pagination fixture %'
        order by sort_order, id limit 24 offset 0) p;
  select array_agg(id order by sort_order, id) into v_page2
  from (select id, sort_order from public.menu_items
        where restaurant_id = v_restaurant and status <> 'hidden'
        order by sort_order, id limit 24 offset 24) p;
  select array_agg(id order by sort_order, id) into v_page3
  from (select id, sort_order from public.menu_items
        where restaurant_id = v_restaurant and status <> 'hidden'
        order by sort_order, id limit 24 offset 48) p;

  if coalesce(array_length(v_page1, 1), 0) <> 24
     or coalesce(array_length(v_page2, 1), 0) <> 24
     or coalesce(array_length(v_page3, 1), 0) <> 13 then
    raise exception 'Pagination page sizes are incorrect';
  end if;
  if v_page1 && v_page2 or v_page1 && v_page3 or v_page2 && v_page3 then
    raise exception 'Pagination returned duplicate rows across pages';
  end if;

  select count(*) > 24 into v_has_more
  from (select id from public.menu_items
        where restaurant_id = v_restaurant and status <> 'hidden'
        order by sort_order, id limit 25 offset 0) p;
  if not v_has_more then raise exception 'First page failed to advertise a continuation'; end if;

  select count(*) > 24 into v_has_more
  from (select id from public.menu_items
        where restaurant_id = v_restaurant and status <> 'hidden'
        order by sort_order, id limit 25 offset 48) p;
  if v_has_more then raise exception 'Final page incorrectly advertises a continuation'; end if;

  raise notice 'STOREFRONT PAGINATION PASSED: 61 rows in 24/24/13 bounded pages without duplicates';
end
$$;
