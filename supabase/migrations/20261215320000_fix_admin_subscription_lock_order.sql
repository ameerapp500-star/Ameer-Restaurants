-- Keep administrative subscription assignment consistent with the plan-first
-- lock order used by plan-capacity validation and trial assignment.
-- This prevents a plan update (plan row -> restaurant locks) from deadlocking
-- with an administrative assignment (restaurant lock -> plan row).
create or replace function public.platform_set_restaurant_subscription(
  p_restaurant_id uuid,
  p_plan_id uuid,
  p_status text,
  p_period_start timestamptz,
  p_period_end timestamptz,
  p_actor_user_id uuid,
  p_event_type text default 'created',
  p_details jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_previous text;
begin
  if p_status not in ('trialing','active','past_due','cancelled','expired') then
    raise exception 'Invalid subscription status';
  end if;
  if p_event_type not in ('created','activated','renewed','payment_failed','cancelled','expired','plan_changed') then
    raise exception 'Invalid subscription event';
  end if;
  if p_period_start is null or (p_period_end is not null and p_period_end <= p_period_start) then
    raise exception 'Invalid billing period';
  end if;
  if jsonb_typeof(coalesce(p_details, '{}'::jsonb)) <> 'object' then
    raise exception 'Invalid event details';
  end if;
  if not exists (select 1 from private.platform_admins a where a.user_id = p_actor_user_id) then
    raise exception 'Platform administrator access required';
  end if;
  if not exists (select 1 from public.restaurants r where r.id = p_restaurant_id) then
    raise exception 'Restaurant not found';
  end if;

  -- Lock the plan first, matching plan-limit changes and trial assignment.
  -- Keep inactive plans assignable here: this is an explicit platform-admin action.
  perform 1
  from public.subscription_plans p
  where p.id = p_plan_id
  for share;
  if not found then
    raise exception 'Subscription plan not found';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_restaurant_id::text, 0));

  select s.id, s.status into v_id, v_previous
  from private.restaurant_subscriptions s
  where s.restaurant_id = p_restaurant_id
    and s.status in ('trialing','active','past_due')
  for update;

  if v_id is null then
    insert into private.restaurant_subscriptions
      (restaurant_id, plan_id, status, starts_at, current_period_start, current_period_end, created_by)
    values
      (p_restaurant_id, p_plan_id, p_status, p_period_start, p_period_start, p_period_end, p_actor_user_id)
    returning id into v_id;
  else
    update private.restaurant_subscriptions
    set plan_id = p_plan_id, status = p_status, starts_at = p_period_start,
        current_period_start = p_period_start, current_period_end = p_period_end,
        cancel_at_period_end = false, updated_at = now()
    where id = v_id;
  end if;

  insert into private.subscription_events
    (subscription_id, actor_user_id, event_type, previous_status, new_status, details)
  values
    (v_id, p_actor_user_id, p_event_type, v_previous, p_status,
     coalesce(p_details, '{}'::jsonb));
  return v_id;
end;
$$;
revoke all on function public.platform_set_restaurant_subscription(uuid,uuid,text,timestamptz,timestamptz,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.platform_set_restaurant_subscription(uuid,uuid,text,timestamptz,timestamptz,uuid,text,jsonb) to service_role;
