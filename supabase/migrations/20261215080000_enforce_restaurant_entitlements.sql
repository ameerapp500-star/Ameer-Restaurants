-- Server-only check used by public storefront and order endpoints.
create or replace function public.restaurant_has_current_subscription(target_restaurant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from private.restaurant_subscriptions s
    where s.restaurant_id = target_restaurant
      and s.status in ('trialing','active')
      and (s.current_period_end is null or s.current_period_end > now())
  );
$function$;
revoke all on function public.restaurant_has_current_subscription(uuid) from public, anon, authenticated;
grant execute on function public.restaurant_has_current_subscription(uuid) to service_role;

-- Enforce restaurant plan limits in the database, not only in browser UI.
-- Restaurants may prepare a draft menu before a trial/plan is assigned, but
-- publishing requires a current trialing or active subscription.

create or replace function private.enforce_menu_item_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer;
  v_count bigint;
begin
  if tg_op = 'UPDATE' and new.restaurant_id = old.restaurant_id then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(new.restaurant_id::text, 0));

  select p.max_menu_items into v_limit
  from private.restaurant_subscriptions s
  join public.subscription_plans p on p.id = s.plan_id
  where s.restaurant_id = new.restaurant_id
    and s.status in ('trialing','active')
    and (s.current_period_end is null or s.current_period_end > now())
  order by s.created_at desc
  limit 1;

  if found and v_limit is not null then
    select count(*) into v_count
    from public.menu_items i
    where i.restaurant_id = new.restaurant_id;
    if v_count >= v_limit then
      raise exception 'وصل المطعم إلى الحد الأقصى للوجبات في خطته الحالية (%).', v_limit
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_menu_item_plan_limit() from public, anon, authenticated;

drop trigger if exists menu_items_plan_limit on public.menu_items;
create trigger menu_items_plan_limit
before insert or update of restaurant_id on public.menu_items
for each row execute function private.enforce_menu_item_plan_limit();


create or replace function private.enforce_restaurant_staff_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer;
  v_count bigint;
begin
  if new.role = 'owner' then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.restaurant_id = old.restaurant_id
     and new.role = old.role then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(new.restaurant_id::text, 0));

  select p.max_staff into v_limit
  from private.restaurant_subscriptions s
  join public.subscription_plans p on p.id = s.plan_id
  where s.restaurant_id = new.restaurant_id
    and s.status in ('trialing','active')
    and (s.current_period_end is null or s.current_period_end > now())
  order by s.created_at desc
  limit 1;

  if found and v_limit is not null then
    if tg_op = 'UPDATE' then
      select count(*) into v_count
      from public.restaurant_members m
      where m.restaurant_id = new.restaurant_id
        and m.role <> 'owner'
        and (m.user_id, m.restaurant_id) <> (old.user_id, old.restaurant_id);
    else
      select count(*) into v_count
      from public.restaurant_members m
      where m.restaurant_id = new.restaurant_id
        and m.role <> 'owner';
    end if;
    if v_count >= v_limit then
      raise exception 'وصل المطعم إلى الحد الأقصى للموظفين في خطته الحالية (%).', v_limit
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_restaurant_staff_plan_limit() from public, anon, authenticated;

drop trigger if exists restaurant_members_plan_limit on public.restaurant_members;
create trigger restaurant_members_plan_limit
before insert or update of restaurant_id, role on public.restaurant_members
for each row execute function private.enforce_restaurant_staff_plan_limit();


create or replace function private.require_subscription_before_publish()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan_id uuid;
  v_limit integer;
  v_count bigint;
begin
  if new.status <> 'published' or old.status = 'published' then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(new.id::text, 0));

  select p.id, p.max_menu_items
    into v_plan_id, v_limit
  from private.restaurant_subscriptions s
  join public.subscription_plans p on p.id = s.plan_id
  where s.restaurant_id = new.id
    and s.status in ('trialing','active')
    and (s.current_period_end is null or s.current_period_end > now())
  order by s.created_at desc
  limit 1;

  if v_plan_id is null then
    raise exception 'يجب تفعيل تجربة أو خطة اشتراك قبل نشر موقع المطعم.'
      using errcode = 'check_violation';
  end if;

  if v_limit is not null then
    select count(*) into v_count
    from public.menu_items i
    where i.restaurant_id = new.id;
    if v_count > v_limit then
      raise exception 'عدد الوجبات يتجاوز الحد المسموح في الخطة (%).', v_limit
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.require_subscription_before_publish() from public, anon, authenticated;

drop trigger if exists restaurants_require_subscription_before_publish on public.restaurants;
create trigger restaurants_require_subscription_before_publish
before update of status on public.restaurants
for each row execute function private.require_subscription_before_publish();

create index if not exists restaurant_subscriptions_entitlement_lookup_idx
  on private.restaurant_subscriptions(restaurant_id, status, current_period_end);

-- A plan cannot be assigned if the restaurant already exceeds its limits.
create or replace function private.validate_subscription_plan_capacity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_menu_limit integer;
  v_staff_limit integer;
  v_menu_count bigint;
  v_staff_count bigint;
begin
  if new.status not in ('trialing','active') then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(new.restaurant_id::text, 0));

  select p.max_menu_items, p.max_staff
    into v_menu_limit, v_staff_limit
  from public.subscription_plans p
  where p.id = new.plan_id;

  if not found then
    raise exception 'Subscription plan not found';
  end if;

  if v_menu_limit is not null then
    select count(*) into v_menu_count
    from public.menu_items i
    where i.restaurant_id = new.restaurant_id;
    if v_menu_count > v_menu_limit then
      raise exception 'Restaurant menu already exceeds the selected plan limit (%).', v_menu_limit
        using errcode = 'check_violation';
    end if;
  end if;

  if v_staff_limit is not null then
    select count(*) into v_staff_count
    from public.restaurant_members m
    where m.restaurant_id = new.restaurant_id
      and m.role <> 'owner';
    if v_staff_count > v_staff_limit then
      raise exception 'Restaurant staff already exceeds the selected plan limit (%).', v_staff_limit
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end;
$$;
revoke all on function private.validate_subscription_plan_capacity() from public, anon, authenticated;

drop trigger if exists restaurant_subscription_capacity_check on private.restaurant_subscriptions;
create trigger restaurant_subscription_capacity_check
before insert or update of plan_id, status on private.restaurant_subscriptions
for each row execute function private.validate_subscription_plan_capacity();

