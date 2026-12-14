-- Prevent editing a plan below the current usage of restaurants subscribed to it.
-- Serialize against menu/staff mutations with the same per-restaurant advisory lock.
create or replace function private.prevent_plan_limit_reduction_below_usage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_restaurant_id uuid;
  v_menu_count bigint;
  v_staff_count bigint;
begin
  if new.max_menu_items is not distinct from old.max_menu_items
     and new.max_staff is not distinct from old.max_staff then
    return new;
  end if;

  -- Stable lock order avoids deadlocks when one plan is used by many restaurants.
  for v_restaurant_id in
    select distinct s.restaurant_id
    from private.restaurant_subscriptions s
    where s.plan_id = old.id
      and s.status in ('trialing','active')
      and (s.current_period_end is null or s.current_period_end > clock_timestamp())
    order by s.restaurant_id
  loop
    perform pg_advisory_xact_lock(hashtextextended(v_restaurant_id::text, 0));

    if new.max_menu_items is not null then
      select count(*) into v_menu_count
      from public.menu_items i
      where i.restaurant_id = v_restaurant_id;

      if v_menu_count > new.max_menu_items then
        raise exception
          'Cannot reduce the menu limit below current usage for restaurant % (usage %, proposed limit %).',
          v_restaurant_id, v_menu_count, new.max_menu_items
          using errcode = 'check_violation';
      end if;
    end if;

    if new.max_staff is not null then
      select count(*) into v_staff_count
      from public.restaurant_members m
      where m.restaurant_id = v_restaurant_id
        and m.role <> 'owner';

      if v_staff_count > new.max_staff then
        raise exception
          'Cannot reduce the staff limit below current usage for restaurant % (usage %, proposed limit %).',
          v_restaurant_id, v_staff_count, new.max_staff
          using errcode = 'check_violation';
      end if;
    end if;
  end loop;

  return new;
end;
$$;

revoke all on function private.prevent_plan_limit_reduction_below_usage() from public, anon, authenticated;
drop trigger if exists subscription_plan_limit_reduction_guard on public.subscription_plans;
create trigger subscription_plan_limit_reduction_guard
before update of max_menu_items, max_staff on public.subscription_plans
for each row execute function private.prevent_plan_limit_reduction_below_usage();


-- Also serialize new/current plan assignments with plan edits. The explicit row
-- lock prevents a concurrent trial assignment from using stale plan limits or
-- a plan that was deactivated while the assignment was in flight.
create or replace function private.validate_subscription_plan_capacity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_menu_limit integer;
  v_staff_limit integer;
  v_plan_active boolean;
  v_menu_count bigint;
  v_staff_count bigint;
begin
  if new.status not in ('trialing','active') then
    return new;
  end if;

  select p.max_menu_items, p.max_staff, p.is_active
    into v_menu_limit, v_staff_limit, v_plan_active
  from public.subscription_plans p
  where p.id = new.plan_id
  for share;

  if not found then
    raise exception 'Subscription plan not found';
  end if;

  if tg_op = 'INSERT' then
    if not v_plan_active then
      raise exception 'A new subscription requires an active plan';
    end if;
  else
    if not v_plan_active and (
      new.plan_id is distinct from old.plan_id
      or (
        new.status in ('trialing','active')
        and old.status not in ('trialing','active')
      )
    ) then
      raise exception 'A new or reactivated subscription requires an active plan';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(new.restaurant_id::text, 0));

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
