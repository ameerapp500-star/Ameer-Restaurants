-- Keep public menu browsing available while removing anonymous execution
-- of membership helper functions that expose SECURITY DEFINER RPC endpoints.
drop policy if exists "visible categories are public" on public.menu_categories;
drop policy if exists "restaurant editors manage categories" on public.menu_categories;
create policy "public can view published visible categories"
  on public.menu_categories for select to anon
  using (
    is_visible and exists (
      select 1 from public.restaurants r
      where r.id = menu_categories.restaurant_id
        and r.status = 'published'
    )
  );
create policy "authenticated can view public or member categories"
  on public.menu_categories for select to authenticated
  using (
    (
      is_visible and exists (
        select 1 from public.restaurants r
        where r.id = menu_categories.restaurant_id
          and r.status = 'published'
      )
    ) or public.is_restaurant_member(restaurant_id)
  );
create policy "restaurant editors insert categories"
  on public.menu_categories for insert to authenticated
  with check (public.has_restaurant_role(restaurant_id, array['owner','manager','editor']::public.restaurant_member_role[]));
create policy "restaurant editors manage categories"
  on public.menu_categories for update to authenticated
  using (public.has_restaurant_role(restaurant_id, array['owner','manager','editor']::public.restaurant_member_role[]))
  with check (public.has_restaurant_role(restaurant_id, array['owner','manager','editor']::public.restaurant_member_role[]));
create policy "restaurant editors delete categories"
  on public.menu_categories for delete to authenticated
  using (public.has_restaurant_role(restaurant_id, array['owner','manager','editor']::public.restaurant_member_role[]));

drop policy if exists "available menu items are public" on public.menu_items;
drop policy if exists "restaurant editors manage menu items" on public.menu_items;
create policy "public can view published available menu items"
  on public.menu_items for select to anon
  using (
    status <> 'hidden' and exists (
      select 1 from public.restaurants r
      where r.id = menu_items.restaurant_id
        and r.status = 'published'
    )
  );
create policy "authenticated can view public or member menu items"
  on public.menu_items for select to authenticated
  using (
    (
      status <> 'hidden' and exists (
        select 1 from public.restaurants r
        where r.id = menu_items.restaurant_id
          and r.status = 'published'
      )
    ) or public.is_restaurant_member(restaurant_id)
  );
create policy "restaurant editors insert menu items"
  on public.menu_items for insert to authenticated
  with check (public.has_restaurant_role(restaurant_id, array['owner','manager','editor']::public.restaurant_member_role[]));
create policy "restaurant editors manage menu items"
  on public.menu_items for update to authenticated
  using (public.has_restaurant_role(restaurant_id, array['owner','manager','editor']::public.restaurant_member_role[]))
  with check (public.has_restaurant_role(restaurant_id, array['owner','manager','editor']::public.restaurant_member_role[]));
create policy "restaurant editors delete menu items"
  on public.menu_items for delete to authenticated
  using (public.has_restaurant_role(restaurant_id, array['owner','manager','editor']::public.restaurant_member_role[]));

-- Revoke both the global PUBLIC grant and the explicit anon grant.
-- Keep the existing authenticated grant because RLS policies call these helpers.
revoke all on function public.has_restaurant_role(uuid, public.restaurant_member_role[]) from public, anon;
revoke all on function public.is_restaurant_member(uuid) from public, anon;
