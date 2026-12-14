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
