-- Schedule subscription cancellation at the end of the paid/trial period.
create or replace function public.platform_schedule_subscription_cancellation(
  p_subscription_id uuid,
  p_actor_user_id uuid
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_restaurant_id uuid;
  v_status text;
  v_end timestamptz;
  v_cancelled boolean;
begin
  if not exists (
    select 1 from private.platform_admins a where a.user_id = p_actor_user_id
  ) then
    raise exception 'Platform administrator access required';
  end if;

  select restaurant_id into v_restaurant_id
  from private.restaurant_subscriptions
  where id = p_subscription_id;

  if v_restaurant_id is null then
    raise exception 'Subscription not found';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_restaurant_id::text, 0));

  select status, current_period_end, cancel_at_period_end
    into v_status, v_end, v_cancelled
  from private.restaurant_subscriptions
  where id = p_subscription_id
  for update;

  if v_status not in ('trialing','active','past_due') then
    raise exception 'Subscription is not current';
  end if;
  if v_cancelled then
    return v_end;
  end if;
  if v_end is null then
    raise exception 'Cannot schedule cancellation without a period end';
  end if;

  update private.restaurant_subscriptions
  set cancel_at_period_end = true, updated_at = now()
  where id = p_subscription_id;

  insert into private.subscription_events
    (subscription_id, actor_user_id, event_type, previous_status, new_status, details)
  values
    (p_subscription_id, p_actor_user_id, 'cancelled', v_status, v_status,
     jsonb_build_object('cancel_at_period_end', true, 'effective_at', v_end));

  return v_end;
end;
$$;
revoke all on function public.platform_schedule_subscription_cancellation(uuid,uuid) from public, anon, authenticated;
grant execute on function public.platform_schedule_subscription_cancellation(uuid,uuid) to service_role;
