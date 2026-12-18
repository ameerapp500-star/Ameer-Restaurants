-- Post-migration smoke tests for the complete Supabase migration history.
-- Run only against the disposable PostgreSQL instance created by the workflow.

do $$
declare
  v_user uuid := 'a1111111-1111-4111-8111-111111111111';
  v_restaurant public.restaurants%rowtype;
  v_subscription private.restaurant_subscriptions%rowtype;
  v_bucket_public boolean;
  v_jobs integer;
  v_events integer;
  v_category_id uuid;
  v_menu_item_id uuid;
  v_hidden_item_id uuid;
  v_overflow_item_id uuid;
  v_order_id uuid;
  v_item_count integer;
  v_order_total bigint;
  v_rejected boolean;
  v_usage jsonb;
  v_rls_count integer;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise exception 'pg_cron extension was not installed';
  end if;

  select count(*) into v_jobs
  from cron.job
  where jobname in ('ameer-expire-ended-subscriptions', 'ameer-subscription-reminders');
  if v_jobs <> 2 then
    raise exception 'Expected both subscription cron jobs; found %', v_jobs;
  end if;

  select public into v_bucket_public
  from storage.buckets
  where id = 'restaurant-assets';
  if v_bucket_public is distinct from false then
    raise exception 'Restaurant asset bucket must exist and remain private';
  end if;

  insert into public.subscription_plans (
    code, name, description, billing_interval, currency, price_minor,
    max_menu_items, max_staff, custom_domain_enabled, features, is_active, sort_order
  ) values (
    'basic_month', 'Basic', 'Disposable test plan', 'month', 'IQD', 20000,
    20, 1, false, '[]'::jsonb, true, 0
  )
  on conflict (code) do update
  set is_active = true, billing_interval = 'month', currency = 'IQD';

  insert into auth.users(id, email)
  values (v_user, 'migration-chain-test@example.invalid')
  on conflict (id) do nothing;

  perform set_config('request.jwt.claim.sub', v_user::text, false);

  select * into v_restaurant
  from public.create_restaurant_from_approved_application(
    'Full Chain Test Restaurant',
    'full-chain-test-restaurant',
    'Disposable full migration-chain test',
    'IQD',
    '#556143',
    '#c89b52',
    'ar',
    '+9647800000000',
    '+9647800000000',
    'Test address'
  );

  if v_restaurant.id is null then
    raise exception 'Self-service restaurant creation returned no row';
  end if;
  if v_restaurant.status <> 'draft' then
    raise exception 'New restaurant must remain draft; found %', v_restaurant.status;
  end if;
  if v_restaurant.owner_user_id <> v_user then
    raise exception 'New restaurant owner does not match auth.uid()';
  end if;

  if not exists (
    select 1 from public.restaurant_members
    where restaurant_id = v_restaurant.id and user_id = v_user and role = 'owner'
  ) then
    raise exception 'Owner bootstrap trigger did not create owner membership';
  end if;

  select * into v_subscription
  from private.restaurant_subscriptions
  where restaurant_id = v_restaurant.id and status = 'trialing';

  if v_subscription.id is null then
    raise exception 'Automatic trial trigger did not create a trial subscription';
  end if;
  if v_subscription.current_period_end < clock_timestamp() + interval '6 days 23 hours'
     or v_subscription.current_period_end > clock_timestamp() + interval '7 days 1 hour' then
    raise exception 'Trial period is not approximately seven days';
  end if;

  select count(*) into v_events
  from private.subscription_events
  where subscription_id = v_subscription.id
    and event_type = 'created'
    and details->>'source' = 'automatic_restaurant_signup'
    and details->>'trial_days' = '7';

  if v_events <> 1 then
    raise exception 'Expected exactly one seven-day automatic trial event; found %', v_events;
  end if;

  if not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'restaurants' and c.relrowsecurity
  ) then
    raise exception 'RLS is not enabled on public.restaurants';
  end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname = 'private'
      and tablename = 'platform_admins'
      and indexname = 'platform_admins_single_account'
      and indexdef like 'CREATE UNIQUE INDEX%'
  ) then
    raise exception 'The single-platform-admin unique index is missing';
  end if;


  -- Exercise the final owner-order correction function after the complete history.
  insert into public.menu_categories (restaurant_id, name, description, sort_order, is_visible)
  values (v_restaurant.id, 'Full-chain test category', '', 0, true)
  returning id into v_category_id;

  insert into public.menu_items (restaurant_id, category_id, name, price_minor, currency, status)
  values (v_restaurant.id, v_category_id, 'Full-chain test meal', 4000, 'IQD', 'available')
  returning id into v_menu_item_id;

  insert into public.orders (
    restaurant_id, customer_name, customer_phone, delivery_address,
    notes, currency, subtotal_minor, delivery_fee_minor, total_minor
  ) values (
    v_restaurant.id, 'Disposable Test Customer', '+9647800000000',
    'Test address', '', 'IQD', 4000, 0, 4000
  ) returning id into v_order_id;

  insert into public.order_items (
    order_id, menu_item_id, item_name_snapshot, unit_price_minor, quantity, line_total_minor
  ) values (
    v_order_id, v_menu_item_id, 'Full-chain test meal', 4000, 1, 4000
  );

  perform public.owner_edit_restaurant_order(
    v_restaurant.id,
    v_order_id,
    jsonb_build_array(jsonb_build_object('menu_item_id', v_menu_item_id, 'quantity', 2))
  );

  select subtotal_minor into v_order_total from public.orders where id = v_order_id;
  select count(*) into v_item_count from public.order_items where order_id = v_order_id and quantity = 2;
  if v_order_total <> 8000 or v_item_count <> 1 then
    raise exception 'Valid owner order correction did not recalculate totals and items';
  end if;

  insert into public.menu_items (restaurant_id, category_id, name, price_minor, currency, status)
  values (v_restaurant.id, v_category_id, 'Hidden test meal', 1000, 'IQD', 'hidden')
  returning id into v_hidden_item_id;

  v_rejected := false;
  begin
    perform public.owner_edit_restaurant_order(
      v_restaurant.id,
      v_order_id,
      jsonb_build_array(jsonb_build_object('menu_item_id', v_hidden_item_id, 'quantity', 1))
    );
    raise exception 'Expected hidden menu item rejection';
  exception when sqlstate '22023' then
    v_rejected := true;
  end;
  if not v_rejected then
    raise exception 'Hidden menu item was accepted for an owner order correction';
  end if;

  insert into public.menu_items (restaurant_id, category_id, name, price_minor, currency, status)
  values (v_restaurant.id, v_category_id, 'Overflow test meal', 9223372036854775807, 'IQD', 'available')
  returning id into v_overflow_item_id;

  v_rejected := false;
  begin
    perform public.owner_edit_restaurant_order(
      v_restaurant.id,
      v_order_id,
      jsonb_build_array(jsonb_build_object('menu_item_id', v_overflow_item_id, 'quantity', 2))
    );
    raise exception 'Expected bigint overflow rejection';
  exception when sqlstate '22003' then
    v_rejected := true;
  end;
  if not v_rejected then
    raise exception 'Overflowing owner order correction was accepted';
  end if;

  select subtotal_minor into v_order_total from public.orders where id = v_order_id;
  select count(*) into v_item_count from public.order_items where order_id = v_order_id and quantity = 2;
  if v_order_total <> 8000 or v_item_count <> 1 then
    raise exception 'Failed owner order correction changed the previous valid order';
  end if;

  select count(*) into v_rls_count
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'private'
    and c.relname in ('order_rate_limits','restaurant_staff_invitations')
    and c.relrowsecurity;
  if v_rls_count <> 2 then
    raise exception 'RLS must be enabled on both private rate-limit and staff-invitation tables';
  end if;

  if not has_function_privilege('service_role', 'public.platform_admin_usage_snapshot()', 'EXECUTE')
     or has_function_privilege('anon', 'public.platform_admin_usage_snapshot()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.platform_admin_usage_snapshot()', 'EXECUTE') then
    raise exception 'Platform usage snapshot must be executable only by service_role';
  end if;

  v_usage := public.platform_admin_usage_snapshot();
  if (v_usage->>'database_bytes')::bigint <= 0
     or pg_catalog.jsonb_typeof(v_usage->'per_restaurant') <> 'array' then
    raise exception 'Platform usage snapshot did not return valid database and tenant aggregates';
  end if;

  raise notice 'FULL MIGRATION CHAIN PASSED: draft restaurant, owner bootstrap, seven-day trial, event history, private storage, pg_cron jobs, RLS, and atomic order correction';
end
$$;

select 'Full Supabase migration-chain smoke tests passed' as result;
