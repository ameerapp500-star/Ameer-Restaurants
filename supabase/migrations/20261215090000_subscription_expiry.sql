-- Expire ended subscriptions and record each transition exactly once.
create or replace function public.platform_expire_ended_subscriptions()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  with due as (
    select s.id, s.status
    from private.restaurant_subscriptions s
    where s.status in ('trialing','active','past_due')
      and s.current_period_end is not null
      and s.current_period_end <= now()
    for update
  ),
  changed as (
    update private.restaurant_subscriptions s
    set status = 'expired', updated_at = now()
    from due d
    where s.id = d.id
    returning s.id, d.status as previous_status, s.status as new_status
  )
  insert into private.subscription_events
    (subscription_id, actor_user_id, event_type, previous_status, new_status, details)
  select id, null, 'expired', previous_status, new_status,
         '{"reason":"period_ended","source":"system"}'::jsonb
  from changed;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.platform_expire_ended_subscriptions() from public, anon, authenticated;
grant execute on function public.platform_expire_ended_subscriptions() to service_role;
