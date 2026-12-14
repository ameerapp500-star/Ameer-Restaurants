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
