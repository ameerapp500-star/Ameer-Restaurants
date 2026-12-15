-- Enforce the documented order-update boundary in PostgreSQL.
-- Restaurant owners/managers may change status only; editors and all other
-- authenticated users cannot update orders. Service-role order submission is
-- unaffected because it inserts orders and does not use the authenticated role.
create or replace function private.protect_order_updates()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.role() = 'authenticated' then
    if not public.has_restaurant_role(
      old.restaurant_id,
      array['owner','manager']::public.restaurant_member_role[]
    ) then
      raise exception 'Only restaurant owners and managers may update orders'
        using errcode = '42501';
    end if;

    if row(
      new.id,
      new.restaurant_id,
      new.customer_user_id,
      new.customer_name,
      new.customer_phone,
      new.delivery_address,
      new.notes,
      new.currency,
      new.subtotal_minor,
      new.delivery_fee_minor,
      new.total_minor,
      new.created_at,
      new.idempotency_key,
      new.request_fingerprint
    ) is distinct from row(
      old.id,
      old.restaurant_id,
      old.customer_user_id,
      old.customer_name,
      old.customer_phone,
      old.delivery_address,
      old.notes,
      old.currency,
      old.subtotal_minor,
      old.delivery_fee_minor,
      old.total_minor,
      old.created_at,
      old.idempotency_key,
      old.request_fingerprint
    ) then
      raise exception 'Order updates may change status only'
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.protect_order_updates() from public, anon, authenticated;
drop trigger if exists orders_protect_updates on public.orders;
create trigger orders_protect_updates
before update on public.orders
for each row
execute function private.protect_order_updates();

comment on function private.protect_order_updates() is
  'Restricts authenticated order updates to status-only changes by restaurant owners/managers; protects tenant, customer and server-calculated financial snapshots.';
