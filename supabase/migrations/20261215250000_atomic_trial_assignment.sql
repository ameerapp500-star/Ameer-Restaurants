-- Trial assignment must never replace an existing active/trial/past-due subscription.
-- This invariant is enforced atomically in the database, not through a capped admin list.
create or replace function public.platform_assign_restaurant_trial(
  p_restaurant_id uuid,
  p_plan_id uuid,
  p_trial_days integer,
  p_actor_user_id uuid
)
returns table (
  subscription_id uuid,
  status text,
  current_period_start timestamptz,
  current_period_end timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_subscription_id uuid;
  v_current_subscription_id uuid;
  v_start timestamptz;
  v_end timestamptz;
begin
  if p_trial_days is null or p_trial_days < 1 or p_trial_days > 90 then
    raise exception 'Trial duration must be between 1 and 90 days';
  end if;
  if not exists (
    select 1 from private.platform_admins a where a.user_id = p_actor_user_id
  ) then
    raise exception 'Platform administrator access required';
  end if;
  if not exists (
    select 1 from public.restaurants r where r.id = p_restaurant_id
  ) then
    raise exception 'Restaurant not found';
  end if;
  -- Lock the plan row before the restaurant advisory lock. Plan-limit edits
  -- take the plan row lock first and then lock affected restaurants; keeping
  -- the same order here prevents a plan-edit/trial-assignment deadlock.
  perform 1
  from public.subscription_plans p
  where p.id = p_plan_id and p.is_active = true
  for share;
  if not found then
    raise exception 'Active subscription plan not found';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_restaurant_id::text, 0));

  -- Normalize any subscription whose period has ended before checking for a current one.
  with due as (
    select s.id, s.status
    from private.restaurant_subscriptions s
    where s.restaurant_id = p_restaurant_id
      and s.status in ('trialing','active','past_due')
      and s.current_period_end is not null
      and s.current_period_end <= clock_timestamp()
    for update
  ),
  changed as (
    update private.restaurant_subscriptions s
    set status = 'expired', updated_at = clock_timestamp()
    from due d
    where s.id = d.id
    returning s.id, d.status as previous_status, s.status as new_status
  )
  insert into private.subscription_events (
    subscription_id, actor_user_id, event_type,
    previous_status, new_status, details
  )
  select id, p_actor_user_id, 'expired', previous_status, new_status,
         jsonb_build_object('reason','period_ended','source','trial_assignment')
  from changed;

  select s.id into v_current_subscription_id
  from private.restaurant_subscriptions s
  where s.restaurant_id = p_restaurant_id
    and s.status in ('trialing','active','past_due')
    and (s.current_period_end is null or s.current_period_end > clock_timestamp())
  limit 1
  for update;

  if v_current_subscription_id is not null then
    raise exception 'Restaurant already has a current subscription';
  end if;

  v_start := clock_timestamp();
  v_end := v_start + make_interval(days => p_trial_days);

  insert into private.restaurant_subscriptions (
    restaurant_id, plan_id, status, starts_at,
    current_period_start, current_period_end, created_by
  ) values (
    p_restaurant_id, p_plan_id, 'trialing', v_start,
    v_start, v_end, p_actor_user_id
  ) returning id into v_subscription_id;

  insert into private.subscription_events (
    subscription_id, actor_user_id, event_type,
    previous_status, new_status, details
  ) values (
    v_subscription_id, p_actor_user_id, 'created',
    null, 'trialing',
    jsonb_build_object('source','platform_admin_trial','trial_days',p_trial_days)
  );

  return query select v_subscription_id, 'trialing'::text, v_start, v_end;
end;
$$;
revoke all on function public.platform_assign_restaurant_trial(uuid,uuid,integer,uuid) from public, anon, authenticated;
grant execute on function public.platform_assign_restaurant_trial(uuid,uuid,integer,uuid) to service_role;
