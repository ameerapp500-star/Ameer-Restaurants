-- Recheck subscription entitlement inside the order transaction.
-- This closes the race between the Edge Function precheck and order insertion.
create or replace function private.require_current_subscription_for_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.restaurant_id::text, 0));

  if not exists (
    select 1
    from private.restaurant_subscriptions s
    where s.restaurant_id = new.restaurant_id
      and s.status in ('trialing','active')
      and (s.current_period_end is null or s.current_period_end > clock_timestamp())
  ) then
    raise exception 'A current restaurant subscription is required to accept orders'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;
revoke all on function private.require_current_subscription_for_order() from public, anon, authenticated;
drop trigger if exists orders_require_current_subscription on public.orders;
create trigger orders_require_current_subscription
before insert on public.orders
for each row execute function private.require_current_subscription_for_order();
