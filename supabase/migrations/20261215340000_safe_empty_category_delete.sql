-- Delete a menu category only when it is empty. Locking the category row
-- serializes this check against concurrent menu-item inserts through the FK.
create or replace function public.delete_empty_menu_category(
  p_restaurant_id uuid,
  p_category_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_restaurant_role(
    p_restaurant_id,
    array['owner','manager','editor']::public.restaurant_member_role[]
  ) then
    raise exception 'Restaurant category management access required';
  end if;

  perform 1
  from public.menu_categories c
  where c.id = p_category_id
    and c.restaurant_id = p_restaurant_id
  for update;

  if not found then
    raise exception 'Menu category not found';
  end if;

  if exists (
    select 1
    from public.menu_items i
    where i.restaurant_id = p_restaurant_id
      and i.category_id = p_category_id
  ) then
    raise exception 'Move or delete all menu items before deleting this category';
  end if;

  delete from public.menu_categories
  where id = p_category_id
    and restaurant_id = p_restaurant_id;

  return found;
end;
$$;

revoke all on function public.delete_empty_menu_category(uuid, uuid) from public, anon, authenticated;
grant execute on function public.delete_empty_menu_category(uuid, uuid) to authenticated;
