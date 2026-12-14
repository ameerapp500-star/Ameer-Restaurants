-- Owner-only staff directory: expose only members of the selected restaurant.
create or replace function public.list_my_restaurant_staff(p_restaurant_id uuid)
returns table (
  user_id uuid,
  email text,
  role public.restaurant_member_role,
  joined_at timestamptz
)
language plpgsql
stable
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

  return query
  select rm.user_id, u.email::text, rm.role, rm.created_at
  from public.restaurant_members rm
  join auth.users u on u.id = rm.user_id
  where rm.restaurant_id = p_restaurant_id
  order by case when rm.role = 'owner' then 0 else 1 end, rm.created_at;
end;
$$;
revoke all on function public.list_my_restaurant_staff(uuid) from public, anon;
grant execute on function public.list_my_restaurant_staff(uuid) to authenticated;
