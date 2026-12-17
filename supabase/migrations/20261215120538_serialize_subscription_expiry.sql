-- Expiry must take the same restaurant-scoped advisory lock as trial assignment,
-- subscription changes, order acceptance, and capacity checks. Process restaurants
-- in a stable order to avoid cross-tenant lock inversions.
create or replace function public.platform_expire_ended_subscriptions()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_restaurant_id uuid;
  v_batch_count integer;
  v_total_count integer := 0;
begin
  for v_restaurant_id in
    select distinct s.restaurant_id
    from private.restaurant_subscriptions s
    where s.status in ('trialing','active','past_due')
      and s.current_period_end is not null
      and s.current_period_end <= clock_timestamp()
    order by s.restaurant_id
  loop
    perform pg_advisory_xact_lock(hashtextextended(v_restaurant_id::text, 0));

    with due as (
      select s.id, s.status
      from private.restaurant_subscriptions s
      where s.restaurant_id = v_restaurant_id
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
    insert into private.subscription_events
      (subscription_id, actor_user_id, event_type, previous_status, new_status, details)
    select id, null, 'expired', previous_status, new_status,
           '{"reason":"period_ended","source":"system"}'::jsonb
    from changed;

    get diagnostics v_batch_count = row_count;
    v_total_count := v_total_count + v_batch_count;
  end loop;

  return v_total_count;
end;
$$;

revoke all on function public.platform_expire_ended_subscriptions() from public, anon, authenticated;
grant execute on function public.platform_expire_ended_subscriptions() to service_role;
