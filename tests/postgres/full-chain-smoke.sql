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

  raise notice 'FULL MIGRATION CHAIN PASSED: draft restaurant, owner bootstrap, seven-day trial, event history, private storage, pg_cron jobs, and RLS';
end
$$;

select 'Full Supabase migration-chain smoke tests passed' as result;
