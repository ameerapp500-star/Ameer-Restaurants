-- Close the entitlement time-of-check/time-of-use gap for order creation.
-- The Edge Function performs an early check for a friendly response, but the
-- database must re-check and lock the current subscription in the same
-- transaction that inserts the order. This serializes order acceptance against
-- subscription expiry/cancellation updates.
create or replace function private.require_current_subscription_for_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_subscription_id uuid;
begin
  -- Use the same per-restaurant lock order as subscription assignment,
  -- expiry processing, and capacity enforcement before taking the row lock.
  perform pg_advisory_xact_lock(hashtextextended(new.restaurant_id::text, 0));

  select s.id
    into v_subscription_id
  from private.restaurant_subscriptions s
  where s.restaurant_id = new.restaurant_id
    and s.status in ('trialing', 'active')
    and (s.current_period_end is null or s.current_period_end > clock_timestamp())
  order by s.created_at desc
  limit 1
  for share;

  if v_subscription_id is null then
    raise exception 'Restaurant subscription is not current; order cannot be accepted'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

revoke all on function private.require_current_subscription_for_order() from public, anon, authenticated;

drop trigger if exists orders_require_current_subscription on public.orders;
create trigger orders_require_current_subscription
before insert or update of restaurant_id on public.orders
for each row
execute function private.require_current_subscription_for_order();

comment on function private.require_current_subscription_for_order() is
  'Atomically validates and share-locks the current restaurant subscription while an order is inserted or moved to a restaurant.';
