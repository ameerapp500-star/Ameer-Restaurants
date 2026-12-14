-- Staff may process orders, but only owners/managers can change their status.
-- Editors retain read access to order details but cannot mutate order records.
drop policy if exists "restaurant staff update orders" on public.orders;
create policy "owners and managers update order status"
  on public.orders for update to authenticated
  using (
    public.has_restaurant_role(
      restaurant_id,
      array['owner','manager']::public.restaurant_member_role[]
    )
  )
  with check (
    public.has_restaurant_role(
      restaurant_id,
      array['owner','manager']::public.restaurant_member_role[]
    )
  );

-- Prevent client-side edits to customer identity, item totals, payment data,
-- restaurant ownership, and timestamps through the general table UPDATE grant.
revoke update on public.orders from authenticated;
grant update (status) on public.orders to authenticated;
