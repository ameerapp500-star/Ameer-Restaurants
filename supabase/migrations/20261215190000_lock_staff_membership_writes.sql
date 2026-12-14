-- Lock membership writes behind owner-only RPCs.
-- Invitation acceptance remains the only self-service membership insertion path.
revoke insert, update, delete on public.restaurant_members from authenticated;
grant select on public.restaurant_members to authenticated;
drop policy if exists "owners manage memberships" on public.restaurant_members;

create or replace function public.update_restaurant_staff_role(
  p_restaurant_id uuid,
  p_user_id uuid,
  p_role public.restaurant_member_role
)
returns table (user_id uuid, role public.restaurant_member_role)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.has_restaurant_role(
    p_restaurant_id,
    array['owner']::public.restaurant_member_role[]
  ) then
    raise exception 'Restaurant owner access required';
  end if;
  if p_role not in ('manager','editor') then
    raise exception 'Only manager or editor roles can be assigned';
  end if;
  return query
    update public.restaurant_members rm
    set role = p_role
    where rm.restaurant_id = p_restaurant_id
      and rm.user_id = p_user_id
      and rm.role <> 'owner'
    returning rm.user_id, rm.role;
  if not found then
    raise exception 'Staff membership not found or cannot be changed';
  end if;
end;
$$;

create or replace function public.remove_restaurant_staff_member(
  p_restaurant_id uuid,
  p_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_removed_user_id uuid;
begin
  if auth.uid() is null or not public.has_restaurant_role(
    p_restaurant_id,
    array['owner']::public.restaurant_member_role[]
  ) then
    raise exception 'Restaurant owner access required';
  end if;
  delete from public.restaurant_members rm
  where rm.restaurant_id = p_restaurant_id
    and rm.user_id = p_user_id
    and rm.role <> 'owner'
  returning rm.user_id into v_removed_user_id;
  if v_removed_user_id is null then
    raise exception 'Staff membership not found or cannot be removed';
  end if;
  return v_removed_user_id;
end;
$$;

revoke all on function public.update_restaurant_staff_role(uuid,uuid,public.restaurant_member_role) from public, anon;
revoke all on function public.remove_restaurant_staff_member(uuid,uuid) from public, anon;
grant execute on function public.update_restaurant_staff_role(uuid,uuid,public.restaurant_member_role) to authenticated;
grant execute on function public.remove_restaurant_staff_member(uuid,uuid) to authenticated;

-- Public storefront data is served through the validated Edge Function using
-- service_role; anonymous clients do not need direct table reads.
revoke select on public.restaurants, public.menu_categories, public.menu_items from anon;
