-- Enforce the restaurant order lifecycle in the database, not only in the dashboard.
create or replace function private.enforce_order_status_transition()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  transition_allowed boolean := false;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  transition_allowed := case old.status
    when 'new' then new.status in ('confirmed', 'cancelled')
    when 'confirmed' then new.status in ('preparing', 'cancelled')
    when 'preparing' then new.status in ('ready', 'cancelled')
    when 'ready' then new.status in ('completed', 'cancelled')
    else false
  end;

  if not transition_allowed then
    raise exception 'Invalid order status transition: % -> %', old.status, new.status
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_order_status_transition() from public, anon, authenticated;
drop trigger if exists orders_enforce_status_transition on public.orders;
create trigger orders_enforce_status_transition
before update of status on public.orders
for each row
execute function private.enforce_order_status_transition();
