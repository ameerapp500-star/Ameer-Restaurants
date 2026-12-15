-- Allow owners and managers to correct an order's status when it was selected incorrectly.
-- The existing protect_order_updates trigger still restricts authenticated updates
-- to status-only changes by restaurant owners/managers.
create or replace function private.enforce_order_status_transition()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  if new.status::text not in ('new', 'confirmed', 'preparing', 'ready', 'completed', 'cancelled') then
    raise exception 'Invalid order status: %', new.status
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_order_status_transition() from public, anon, authenticated;

comment on function private.enforce_order_status_transition() is
  'Allows restaurant owners/managers to correct an order to any recognized status; authorization and status-only field protection remain enforced by orders_protect_updates.';
