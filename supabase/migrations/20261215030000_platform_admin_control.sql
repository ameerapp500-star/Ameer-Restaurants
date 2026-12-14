-- Trusted platform operator access. Never use user-editable auth metadata for this role.
create table if not exists private.platform_admins (
  user_id uuid primary key references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
create table if not exists private.platform_admin_audit (
  id bigint generated always as identity primary key,
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in ('restaurant_suspended','restaurant_restored')),
  restaurant_id uuid not null references public.restaurants(id) on delete restrict,
  previous_status public.restaurant_status not null,
  new_status public.restaurant_status not null,
  created_at timestamptz not null default now()
);
alter table private.platform_admins enable row level security;
alter table private.platform_admin_audit enable row level security;
revoke all on private.platform_admins, private.platform_admin_audit from public, anon, authenticated;

-- The caller can only test their own authenticated identity; no user ID parameter exists.
create or replace function public.is_current_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.platform_admins pa
    where pa.user_id = (select auth.uid())
  );
$$;
revoke all on function public.is_current_platform_admin() from public, anon;
grant execute on function public.is_current_platform_admin() to authenticated;

-- Atomically moderate a restaurant and write the immutable audit record.
create or replace function public.platform_admin_set_restaurant_status(
  p_restaurant_id uuid,
  p_action text,
  p_actor_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.restaurant_status;
  v_next public.restaurant_status;
begin
  if p_action not in ('suspend','restore') then
    raise exception 'Unsupported platform action';
  end if;
  if not exists (select 1 from private.platform_admins pa where pa.user_id = p_actor_user_id) then
    raise exception 'Platform administrator access required';
  end if;
  select r.status into v_status
  from public.restaurants r
  where r.id = p_restaurant_id
  for update;
  if not found then
    raise exception 'Restaurant not found';
  end if;
  if p_action = 'suspend' then
    if v_status = 'suspended' then
      return jsonb_build_object('ok', true, 'unchanged', true, 'status', v_status);
    end if;
    v_next := 'suspended';
  else
    if v_status <> 'suspended' then
      raise exception 'Only suspended restaurants can be restored';
    end if;
    v_next := 'draft';
  end if;
  update public.restaurants set status = v_next where id = p_restaurant_id;
  insert into private.platform_admin_audit(actor_user_id, action, restaurant_id, previous_status, new_status)
  values (
    p_actor_user_id,
    case when p_action = 'suspend' then 'restaurant_suspended' else 'restaurant_restored' end,
    p_restaurant_id, v_status, v_next
  );
  return jsonb_build_object('ok', true, 'status', v_next);
end;
$$;
revoke all on function public.platform_admin_set_restaurant_status(uuid,text,uuid) from public, anon, authenticated;
grant execute on function public.platform_admin_set_restaurant_status(uuid,text,uuid) to service_role;

-- Return a small audit feed only to the trusted service role for the admin console.
create or replace function public.platform_admin_recent_audit()
returns table (
  id bigint,
  action text,
  restaurant_id uuid,
  restaurant_name text,
  restaurant_slug text,
  actor_user_id uuid,
  previous_status public.restaurant_status,
  new_status public.restaurant_status,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.action, a.restaurant_id, r.name, r.slug,
         a.actor_user_id, a.previous_status, a.new_status, a.created_at
  from private.platform_admin_audit a
  join public.restaurants r on r.id = a.restaurant_id
  order by a.created_at desc
  limit 30;
$$;
revoke all on function public.platform_admin_recent_audit() from public, anon, authenticated;
grant execute on function public.platform_admin_recent_audit() to service_role;
