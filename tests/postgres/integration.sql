-- Executes against a throwaway PostgreSQL database after fixture.sql and the target migration.
do $$
declare
  v_user uuid := '11111111-1111-4111-8111-111111111111';
  v_other_user uuid := '22222222-2222-4222-8222-222222222222';
  v_restaurant uuid;
  v_other_restaurant uuid;
  v_menu_item uuid;
  v_category_id uuid;
  v_other_category_id uuid;
  v_other_menu_item uuid;
  v_overflow_item uuid;
  v_subtotal_overflow_item uuid;
  v_total_overflow_item uuid;
  v_cancel_order uuid;
  v_order uuid;
  v_before_count integer;
  v_after_count integer;
  v_failed boolean;
  v_created public.restaurants%rowtype;
begin
  if has_function_privilege('anon', 'public.create_restaurant_from_approved_application(text,text,text,text,text,text,text,text,text,text)', 'EXECUTE') then
    raise exception 'Anonymous role can execute restaurant creation RPC';
  end if;
  if not has_function_privilege('authenticated', 'public.create_restaurant_from_approved_application(text,text,text,text,text,text,text,text,text,text)', 'EXECUTE') then
    raise exception 'Authenticated role cannot execute restaurant creation RPC';
  end if;
  if has_function_privilege('anon', 'public.owner_edit_restaurant_order(uuid,uuid,jsonb)', 'EXECUTE') then
    raise exception 'Anonymous role can execute order edit RPC';
  end if;
  if not has_function_privilege('authenticated', 'public.owner_edit_restaurant_order(uuid,uuid,jsonb)', 'EXECUTE') then
    raise exception 'Authenticated role cannot execute order edit RPC';
  end if;

  insert into auth.users(id) values (v_user), (v_other_user);

  -- Unauthenticated restaurant creation must fail.
  perform set_config('request.jwt.claim.sub', '', false);
  v_failed := false;
  begin
    perform public.create_restaurant_from_approved_application(
      'Unauthenticated','no-auth-test','', 'IQD','#556143','#c89b52','ar',null,null,null
    );
  exception when others then
    if sqlstate = 'P0001' then v_failed := true; else raise; end if;
  end;
  if not v_failed then raise exception 'Unauthenticated restaurant creation unexpectedly succeeded'; end if;

  perform set_config('request.jwt.claim.sub', v_user::text, false);
  select * into v_created
  from public.create_restaurant_from_approved_application(
    'Integration Restaurant','integration-restaurant','Fixture restaurant','IQD',
    '#556143','#c89b52','ar',null,null,'Test address'
  );
  v_restaurant := v_created.id;
  if v_created.status <> 'draft' then raise exception 'Restaurant must be created as draft'; end if;
  if v_created.owner_user_id <> v_user then raise exception 'Restaurant owner was not assigned to auth.uid()'; end if;

  perform set_config('request.jwt.claim.sub', v_other_user::text, false);
  select id into v_other_restaurant
  from public.create_restaurant_from_approved_application(
    'Other Restaurant','other-integration-restaurant','Other fixture','IQD',
    '#556143','#c89b52','ar',null,null,null
  );
  perform set_config('request.jwt.claim.sub', v_user::text, false);

  insert into public.menu_categories(restaurant_id, name)
  values (v_restaurant, 'Test category') returning id into v_category_id;
  insert into public.menu_categories(restaurant_id, name)
  values (v_other_restaurant, 'Other category') returning id into v_other_category_id;

  insert into public.menu_items(restaurant_id, category_id, name, price_minor, status)
  values (v_restaurant, v_category_id, 'Test meal', 4000, 'available')
  returning id into v_menu_item;

  insert into public.menu_items(restaurant_id, category_id, name, price_minor, status)
  values (v_other_restaurant, v_other_category_id, 'Foreign meal', 1000, 'available')
  returning id into v_other_menu_item;

  insert into public.menu_items(restaurant_id, category_id, name, price_minor, status)
  values (v_restaurant, v_category_id, 'Overflow meal', 200000000000000000, 'available')
  returning id into v_overflow_item;

  insert into public.orders(restaurant_id, customer_name, customer_phone, status, delivery_fee_minor)
  values (v_restaurant, 'Test Customer', '+9647800000000', 'new', 500)
  returning id into v_order;

  insert into public.orders(restaurant_id, customer_name, customer_phone, status, delivery_fee_minor)
  values (v_restaurant, 'Cancel Test', '+9647800000001', 'cancelled', 0)
  returning id into v_cancel_order;


  -- Valid edit: server-side price is used and totals are recalculated.
  perform public.owner_edit_restaurant_order(
    v_restaurant, v_order,
    jsonb_build_array(jsonb_build_object('menu_item_id', v_menu_item, 'quantity', 2))
  );
  if (select subtotal_minor from public.orders where id = v_order) <> 8000 then
    raise exception 'Subtotal calculation failed';
  end if;
  if (select total_minor from public.orders where id = v_order) <> 8500 then
    raise exception 'Total calculation failed';
  end if;
  if (select count(*) from public.order_items where order_id = v_order) <> 1 then
    raise exception 'Valid order edit did not create exactly one item';
  end if;

  -- Managers, like owners, may correct orders.
  update public.restaurant_members set role = 'manager'
   where restaurant_id = v_restaurant and user_id = v_user;
  perform public.owner_edit_restaurant_order(
    v_restaurant, v_order,
    jsonb_build_array(jsonb_build_object('menu_item_id', v_menu_item, 'quantity', 1))
  );
  if (select total_minor from public.orders where id = v_order) <> 4500 then
    raise exception 'Manager order correction failed';
  end if;
  update public.restaurant_members set role = 'owner'
   where restaurant_id = v_restaurant and user_id = v_user;

  -- Invalid quantity must not delete the previous valid order rows.
  select count(*) into v_before_count from public.order_items where order_id = v_order;
  v_failed := false;
  begin
    perform public.owner_edit_restaurant_order(
      v_restaurant, v_order,
      jsonb_build_array(jsonb_build_object('menu_item_id', v_menu_item, 'quantity', 0))
    );
  exception when sqlstate '22023' then v_failed := true;
  end;
  if not v_failed then raise exception 'Invalid quantity was accepted'; end if;
  select count(*) into v_after_count from public.order_items where order_id = v_order;
  if v_after_count <> v_before_count then raise exception 'Invalid payload changed existing order rows'; end if;

  -- A menu item belonging to another restaurant must be rejected.
  v_failed := false;
  begin
    perform public.owner_edit_restaurant_order(
      v_restaurant, v_order,
      jsonb_build_array(jsonb_build_object('menu_item_id', v_other_menu_item, 'quantity', 1))
    );
  exception when sqlstate '22023' then v_failed := true;
  end;
  if not v_failed then raise exception 'Cross-restaurant menu item was accepted'; end if;
  select count(*) into v_after_count from public.order_items where order_id = v_order;
  if v_after_count <> v_before_count then raise exception 'Cross-restaurant payload changed existing order rows'; end if;

  -- Bigint overflow must be rejected before replacing order items.
  v_failed := false;
  begin
    perform public.owner_edit_restaurant_order(
      v_restaurant, v_order,
      jsonb_build_array(jsonb_build_object('menu_item_id', v_overflow_item, 'quantity', 50))
    );
  exception when sqlstate '22003' then v_failed := true;
  end;
  if not v_failed then raise exception 'Overflowing order amount was accepted'; end if;
  select count(*) into v_after_count from public.order_items where order_id = v_order;
  if v_after_count <> v_before_count then raise exception 'Overflow payload changed existing order rows'; end if;

  -- Each line fits bigint, but the combined subtotal must not overflow.
  insert into public.menu_items(restaurant_id, category_id, name, price_minor, status)
  values (v_restaurant, v_category_id, 'Subtotal overflow meal', 100000000000000000, 'available')
  returning id into v_subtotal_overflow_item;
  v_failed := false;
  begin
    perform public.owner_edit_restaurant_order(
      v_restaurant, v_order,
      jsonb_build_array(
        jsonb_build_object('menu_item_id', v_subtotal_overflow_item, 'quantity', 50),
        jsonb_build_object('menu_item_id', v_subtotal_overflow_item, 'quantity', 50)
      )
    );
  exception when sqlstate '22003' then v_failed := true;
  end;
  if not v_failed then raise exception 'Subtotal bigint overflow was accepted'; end if;
  select count(*) into v_after_count from public.order_items where order_id = v_order;
  if v_after_count <> v_before_count then raise exception 'Subtotal overflow changed existing order rows'; end if;

  -- A valid bigint subtotal plus delivery fee must also fit bigint.
  insert into public.menu_items(restaurant_id, category_id, name, price_minor, status)
  values (v_restaurant, v_category_id, 'Total overflow meal', 184467440737095500, 'available')
  returning id into v_total_overflow_item;
  update public.orders set delivery_fee_minor = 1000 where id = v_order;
  v_failed := false;
  begin
    perform public.owner_edit_restaurant_order(
      v_restaurant, v_order,
      jsonb_build_array(jsonb_build_object('menu_item_id', v_total_overflow_item, 'quantity', 50))
    );
  exception when sqlstate '22003' then v_failed := true;
  end;
  if not v_failed then raise exception 'Total bigint overflow was accepted'; end if;
  select count(*) into v_after_count from public.order_items where order_id = v_order;
  if v_after_count <> v_before_count then raise exception 'Total overflow changed existing order rows'; end if;

  -- Wrong restaurant membership must fail closed.
  perform set_config('request.jwt.claim.sub', v_other_user::text, false);
  v_failed := false;
  begin
    perform public.owner_edit_restaurant_order(
      v_restaurant, v_order,
      jsonb_build_array(jsonb_build_object('menu_item_id', v_menu_item, 'quantity', 1))
    );
  exception when sqlstate '42501' then v_failed := true;
  end;
  if not v_failed then raise exception 'Cross-tenant order edit was accepted'; end if;
  perform set_config('request.jwt.claim.sub', v_user::text, false);

  -- NULL, non-array, empty, and oversized item lists must all fail safely.
  v_failed := false;
  begin
    perform public.owner_edit_restaurant_order(v_restaurant, v_order, null::jsonb);
  exception when sqlstate '22023' then v_failed := true;
  end;
  if not v_failed then raise exception 'NULL items payload was accepted'; end if;

  v_failed := false;
  begin
    perform public.owner_edit_restaurant_order(v_restaurant, v_order, '{}'::jsonb);
  exception when sqlstate '22023' then v_failed := true;
  end;
  if not v_failed then raise exception 'Non-array items payload was accepted'; end if;

  v_failed := false;
  begin
    perform public.owner_edit_restaurant_order(v_restaurant, v_order, '[]'::jsonb);
  exception when sqlstate '22023' then v_failed := true;
  end;
  if not v_failed then raise exception 'Empty items payload was accepted'; end if;

  v_failed := false;
  begin
    perform public.owner_edit_restaurant_order(
      v_restaurant, v_order,
      (select jsonb_agg(jsonb_build_object('menu_item_id', v_menu_item, 'quantity', 1))
       from generate_series(1, 51))
    );
  exception when sqlstate '22023' then v_failed := true;
  end;
  if not v_failed then raise exception 'More than 50 items were accepted'; end if;

  -- Malformed item object, malformed UUID, and out-of-range quantity.
  v_failed := false;
  begin
    perform public.owner_edit_restaurant_order(v_restaurant, v_order, '[1]'::jsonb);
  exception when sqlstate '22023' then v_failed := true;
  end;
  if not v_failed then raise exception 'Non-object item was accepted'; end if;

  v_failed := false;
  begin
    perform public.owner_edit_restaurant_order(
      v_restaurant, v_order,
      '[{"menu_item_id":"not-a-uuid","quantity":1}]'::jsonb
    );
  exception when sqlstate '22023' then v_failed := true;
  end;
  if not v_failed then raise exception 'Malformed menu item UUID was accepted'; end if;

  v_failed := false;
  begin
    perform public.owner_edit_restaurant_order(
      v_restaurant, v_order,
      jsonb_build_array(jsonb_build_object('menu_item_id', v_menu_item, 'quantity', 51))
    );
  exception when sqlstate '22023' then v_failed := true;
  end;
  if not v_failed then raise exception 'Quantity above 50 was accepted'; end if;

  select count(*) into v_after_count from public.order_items where order_id = v_order;
  if v_after_count <> v_before_count then
    raise exception 'Malformed payload changed existing order rows';
  end if;

  -- Editor membership must not be allowed to edit restaurant orders.
  update public.restaurant_members set role = 'editor'
   where restaurant_id = v_restaurant and user_id = v_user;
  v_failed := false;
  begin
    perform public.owner_edit_restaurant_order(
      v_restaurant, v_order,
      jsonb_build_array(jsonb_build_object('menu_item_id', v_menu_item, 'quantity', 1))
    );
  exception when sqlstate '42501' then v_failed := true;
  end;
  if not v_failed then raise exception 'Editor role was allowed to edit order'; end if;
  update public.restaurant_members set role = 'owner'
   where restaurant_id = v_restaurant and user_id = v_user;

  -- A menu item marked unavailable cannot be added.
  insert into public.menu_items(restaurant_id, category_id, name, price_minor, status)
  values (v_restaurant, v_category_id, 'Hidden meal', 1500, 'hidden')
  returning id into v_overflow_item;
  v_failed := false;
  begin
    perform public.owner_edit_restaurant_order(
      v_restaurant, v_order,
      jsonb_build_array(jsonb_build_object('menu_item_id', v_overflow_item, 'quantity', 1))
    );
  exception when sqlstate '22023' then v_failed := true;
  end;
  if not v_failed then raise exception 'Unavailable menu item was accepted'; end if;
  select count(*) into v_after_count from public.order_items where order_id = v_order;
  if v_after_count <> v_before_count then
    raise exception 'Unavailable menu item payload changed existing order rows';
  end if;

  -- Completed orders cannot be edited.
  update public.orders set status = 'completed' where id = v_order;
  v_failed := false;
  begin
    perform public.owner_edit_restaurant_order(
      v_restaurant, v_order,
      jsonb_build_array(jsonb_build_object('menu_item_id', v_menu_item, 'quantity', 1))
    );
  exception when check_violation then v_failed := true;
  end;
  if not v_failed then raise exception 'Completed order was editable'; end if;

  -- Cancelled orders are also immutable through this RPC.
  v_failed := false;
  begin
    perform public.owner_edit_restaurant_order(
      v_restaurant, v_cancel_order,
      jsonb_build_array(jsonb_build_object('menu_item_id', v_menu_item, 'quantity', 1))
    );
  exception when check_violation then v_failed := true;
  end;
  if not v_failed then raise exception 'Cancelled order was editable'; end if;
end;
$$;

select 'PostgreSQL hardening integration tests passed' as result;
