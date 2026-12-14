-- Keep exactly one owner membership per restaurant.
-- Existing owner rows are created by the restaurant bootstrap trigger and cannot be removed or downgraded.
create unique index if not exists restaurant_members_one_owner_idx
  on public.restaurant_members(restaurant_id)
  where role = 'owner';

-- A membership with owner role must always match the immutable restaurant owner.
create or replace function private.enforce_restaurant_owner_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  if new.role <> 'owner' then
    return new;
  end if;
  select r.owner_user_id into v_owner
  from public.restaurants r
  where r.id = new.restaurant_id;
  if v_owner is null or new.user_id <> v_owner then
    raise exception 'Only the restaurant account owner can hold the owner role';
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_restaurant_owner_identity() from public, anon, authenticated;
drop trigger if exists restaurant_owner_identity_guard on public.restaurant_members;
create trigger restaurant_owner_identity_guard
before insert or update of restaurant_id, user_id, role on public.restaurant_members
for each row execute function private.enforce_restaurant_owner_identity();
