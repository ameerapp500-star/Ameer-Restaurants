create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
-- Earlier migrations may have installed pgcrypto in public; normalize its location.
alter extension pgcrypto set schema extensions;

-- Private, single-use staff invitations. The raw token is returned once to the owner;
-- only its SHA-256 digest is stored.
create table if not exists private.restaurant_staff_invitations (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  email text not null check (email = lower(trim(email)) and length(email) between 5 and 254),
  role public.restaurant_member_role not null check (role in ('manager','editor')),
  token_hash text not null unique,
  invited_by uuid not null references auth.users(id),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_user_id uuid references auth.users(id),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check ((accepted_at is null) = (accepted_user_id is null))
);
create unique index if not exists restaurant_staff_invites_pending_email_idx
  on private.restaurant_staff_invitations(restaurant_id, lower(email))
  where accepted_at is null and revoked_at is null;
revoke all on private.restaurant_staff_invitations from public, anon, authenticated;

create or replace function public.create_restaurant_staff_invitation(
  p_restaurant_id uuid,
  p_email text,
  p_role public.restaurant_member_role
)
returns table (
  invitation_id uuid,
  invited_email text,
  invited_role public.restaurant_member_role,
  invite_token text,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_token text;
begin
  if auth.uid() is null or not public.has_restaurant_role(
    p_restaurant_id, array['owner']::public.restaurant_member_role[]
  ) then
    raise exception 'Restaurant owner access required';
  end if;
  v_email := lower(trim(p_email));
  if v_email is null or length(v_email) > 254
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid email address';
  end if;
  if p_role not in ('manager','editor') then
    raise exception 'Only manager or editor invitations are allowed';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_restaurant_id::text || ':' || v_email, 0));

  if exists (
    select 1 from public.restaurant_members rm
    join auth.users u on u.id = rm.user_id
    where rm.restaurant_id = p_restaurant_id and lower(u.email) = v_email
  ) then
    raise exception 'This email already has access to the restaurant';
  end if;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');

  insert into private.restaurant_staff_invitations as inv
    (restaurant_id,email,role,token_hash,invited_by,expires_at,accepted_at,accepted_user_id,revoked_at,created_at)
  values
    (p_restaurant_id,v_email,p_role,encode(extensions.digest(v_token,'sha256'),'hex'),auth.uid(),now()+interval '7 days',null,null,null,now())
  on conflict (restaurant_id, (lower(email)))
    where accepted_at is null and revoked_at is null
  do update set
    role = excluded.role,
    token_hash = excluded.token_hash,
    invited_by = excluded.invited_by,
    expires_at = excluded.expires_at,
    accepted_at = null,
    accepted_user_id = null,
    revoked_at = null,
    created_at = now()
  returning inv.id, inv.email, inv.role, inv.expires_at
    into invitation_id, invited_email, invited_role, expires_at;

  invite_token := v_token;
  return next;
end;
$$;
revoke all on function public.create_restaurant_staff_invitation(uuid,text,public.restaurant_member_role) from public, anon;
grant execute on function public.create_restaurant_staff_invitation(uuid,text,public.restaurant_member_role) to authenticated;

create or replace function public.list_restaurant_staff_invitations(p_restaurant_id uuid)
returns table (
  invitation_id uuid,
  invited_email text,
  invited_role public.restaurant_member_role,
  expires_at timestamptz,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.has_restaurant_role(
    p_restaurant_id, array['owner']::public.restaurant_member_role[]
  ) then
    raise exception 'Restaurant owner access required';
  end if;
  return query
  select i.id, i.email, i.role, i.expires_at, i.created_at
  from private.restaurant_staff_invitations i
  where i.restaurant_id = p_restaurant_id
    and i.accepted_at is null and i.revoked_at is null
  order by i.created_at desc;
end;
$$;
revoke all on function public.list_restaurant_staff_invitations(uuid) from public, anon;
grant execute on function public.list_restaurant_staff_invitations(uuid) to authenticated;

create or replace function public.revoke_restaurant_staff_invitation(
  p_restaurant_id uuid,
  p_invitation_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.has_restaurant_role(
    p_restaurant_id, array['owner']::public.restaurant_member_role[]
  ) then
    raise exception 'Restaurant owner access required';
  end if;
  update private.restaurant_staff_invitations i
  set revoked_at = now()
  where i.id = p_invitation_id
    and i.restaurant_id = p_restaurant_id
    and i.accepted_at is null
    and i.revoked_at is null;
  return found;
end;
$$;
revoke all on function public.revoke_restaurant_staff_invitation(uuid,uuid) from public, anon;
grant execute on function public.revoke_restaurant_staff_invitation(uuid,uuid) to authenticated;

create or replace function public.accept_restaurant_staff_invitation(p_invite_token text)
returns table (restaurant_id uuid, role public.restaurant_member_role)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_invited_email text;
  v_restaurant_id uuid;
  v_inv private.restaurant_staff_invitations%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sign in before accepting a staff invitation';
  end if;
  select lower(u.email) into v_email
  from auth.users u
  where u.id = auth.uid() and u.email_confirmed_at is not null;
  if v_email is null then
    raise exception 'Confirm your email address before accepting this invitation';
  end if;
  if p_invite_token is null or p_invite_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Invitation link is invalid';
  end if;

  select i.restaurant_id, i.email into v_restaurant_id, v_invited_email
  from private.restaurant_staff_invitations i
  where i.token_hash = encode(extensions.digest(p_invite_token,'sha256'),'hex');
  if not found then raise exception 'Invitation link is invalid or already used'; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_restaurant_id::text || ':' || v_invited_email, 0));

  select i.* into v_inv
  from private.restaurant_staff_invitations i
  where i.token_hash = encode(extensions.digest(p_invite_token,'sha256'),'hex')
  for update;
  if not found then raise exception 'Invitation link is invalid or already used'; end if;
  if v_inv.revoked_at is not null or v_inv.accepted_at is not null then
    raise exception 'This invitation is no longer active';
  end if;
  if v_inv.expires_at <= now() then raise exception 'This invitation has expired'; end if;
  if v_inv.email <> v_email then
    raise exception 'Sign in using the email address that received this invitation';
  end if;

  if exists (
    select 1 from public.restaurant_members rm
    where rm.restaurant_id = v_inv.restaurant_id and rm.user_id = auth.uid()
  ) then
    raise exception 'Your account already has access to this restaurant';
  end if;

  insert into public.restaurant_members(restaurant_id,user_id,role)
  values (v_inv.restaurant_id,auth.uid(),v_inv.role);
  update private.restaurant_staff_invitations
  set accepted_at = now(), accepted_user_id = auth.uid()
  where id = v_inv.id;

  return query select v_inv.restaurant_id, v_inv.role;
end;
$$;
revoke all on function public.accept_restaurant_staff_invitation(text) from public, anon;
grant execute on function public.accept_restaurant_staff_invitation(text) to authenticated;
