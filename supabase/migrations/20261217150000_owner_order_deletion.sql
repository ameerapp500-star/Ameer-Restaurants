-- Allow only restaurant owners/managers to permanently delete their own orders.
-- order_items are removed automatically by the existing ON DELETE CASCADE foreign key.
drop policy if exists "owners and managers delete restaurant orders" on public.orders;
create policy "owners and managers delete restaurant orders"
  on public.orders for delete to authenticated
  using (
    public.has_restaurant_role(
      restaurant_id,
      array['owner','manager']::public.restaurant_member_role[]
    )
  );

grant delete on public.orders to authenticated;
