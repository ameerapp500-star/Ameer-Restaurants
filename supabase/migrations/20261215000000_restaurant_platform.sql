-- Ameer Restaurants: multi-tenant foundation.
create extension if not exists pgcrypto;
create schema if not exists private;
create type public.restaurant_member_role as enum ('owner','manager','editor');
create type public.restaurant_status as enum ('draft','published','suspended');
create type public.menu_item_status as enum ('available','sold_out','hidden');
create type public.order_status as enum ('new','confirmed','preparing','ready','completed','cancelled');

create table public.restaurants (
 id uuid primary key default gen_random_uuid(),
 owner_user_id uuid not null references auth.users(id) on delete restrict,
 slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and length(slug) between 3 and 60),
 name text not null check (length(trim(name)) between 2 and 100),
 description text not null default '', logo_url text, cover_url text,
 template text not null default 'signature' check (template in ('signature','minimal','vibrant')),
 brand_primary text not null default '#24211c', brand_accent text not null default '#c7a36b',
 currency text not null default 'IQD' check (currency ~ '^[A-Z]{3}$'),
 locale text not null default 'ar', phone text, whatsapp text, address text,
 status public.restaurant_status not null default 'draft',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.restaurant_members (
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role public.restaurant_member_role not null default 'editor',
 created_at timestamptz not null default now(), primary key (restaurant_id,user_id)
);
create table public.menu_categories (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 name text not null check (length(trim(name)) between 1 and 80),
 description text not null default '', sort_order integer not null default 0,
 is_visible boolean not null default true, created_at timestamptz not null default now(),
 unique (restaurant_id,id)
);
create table public.menu_items (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 category_id uuid not null, name text not null check (length(trim(name)) between 1 and 100),
 description text not null default '', image_url text,
 price_minor bigint not null check (price_minor >= 0),
 currency text not null default 'IQD' check (currency ~ '^[A-Z]{3}$'),
 status public.menu_item_status not null default 'available',
 sort_order integer not null default 0, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint menu_item_category_same_restaurant foreign key (restaurant_id,category_id)
 references public.menu_categories(restaurant_id,id) on delete cascade
);
create table public.orders (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete restrict,
 customer_user_id uuid references auth.users(id) on delete set null,
 customer_name text not null check (length(trim(customer_name)) between 2 and 100),
 customer_phone text not null check (length(trim(customer_phone)) between 5 and 30),
 delivery_address text not null default '', notes text not null default '',
 status public.order_status not null default 'new',
 currency text not null default 'IQD' check (currency ~ '^[A-Z]{3}$'),
 subtotal_minor bigint not null default 0 check (subtotal_minor >= 0),
 delivery_fee_minor bigint not null default 0 check (delivery_fee_minor >= 0),
 total_minor bigint not null default 0 check (total_minor >= 0),
 created_at timestamptz not null default now()
);
create table public.order_items (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.orders(id) on delete cascade,
 menu_item_id uuid references public.menu_items(id) on delete set null,
 item_name_snapshot text not null, unit_price_minor bigint not null check (unit_price_minor >= 0),
 quantity integer not null check (quantity between 1 and 50),
 line_total_minor bigint not null check (line_total_minor >= 0)
);
create index restaurants_owner_idx on public.restaurants(owner_user_id);
create index restaurant_members_user_idx on public.restaurant_members(user_id);
create index menu_categories_restaurant_sort_idx on public.menu_categories(restaurant_id,sort_order);
create index menu_items_restaurant_category_sort_idx on public.menu_items(restaurant_id,category_id,sort_order);
create index orders_restaurant_created_idx on public.orders(restaurant_id,created_at desc);
create index order_items_order_idx on public.order_items(order_id);

create function public.is_restaurant_member(target_restaurant uuid)
returns boolean language sql stable security invoker set search_path = ''
as $$ select exists(select 1 from public.restaurant_members rm where rm.restaurant_id=target_restaurant and rm.user_id=(select auth.uid())); $$;
create function public.has_restaurant_role(target_restaurant uuid, allowed_roles public.restaurant_member_role[])
returns boolean language sql stable security invoker set search_path = ''
as $$ select exists(select 1 from public.restaurant_members rm where rm.restaurant_id=target_restaurant and rm.user_id=(select auth.uid()) and rm.role=any(allowed_roles)); $$;

alter table public.restaurants enable row level security;
alter table public.restaurant_members enable row level security;
alter table public.menu_categories enable row level security;
alter table public.menu_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

create policy "published restaurants are public" on public.restaurants for select to anon,authenticated
using (status='published' or owner_user_id=(select auth.uid()) or public.is_restaurant_member(id));
create policy "owners create restaurants" on public.restaurants for insert to authenticated
with check (owner_user_id=(select auth.uid()) and status='draft');
create policy "owners and managers update restaurants" on public.restaurants for update to authenticated
using (owner_user_id=(select auth.uid()) or public.has_restaurant_role(id,array['owner','manager']::public.restaurant_member_role[]))
with check (owner_user_id=(select auth.uid()) or public.has_restaurant_role(id,array['owner','manager']::public.restaurant_member_role[]));
create policy "owners delete draft restaurants" on public.restaurants for delete to authenticated
using (owner_user_id=(select auth.uid()) and status='draft');

create policy "members view own memberships" on public.restaurant_members for select to authenticated
using (user_id=(select auth.uid()));
create policy "owners manage memberships" on public.restaurant_members for all to authenticated
using (public.has_restaurant_role(restaurant_id,array['owner']::public.restaurant_member_role[]))
with check (public.has_restaurant_role(restaurant_id,array['owner']::public.restaurant_member_role[]));

create policy "visible categories are public" on public.menu_categories for select to anon,authenticated
using ((is_visible and exists(select 1 from public.restaurants r where r.id=restaurant_id and r.status='published')) or public.is_restaurant_member(restaurant_id));
create policy "restaurant editors manage categories" on public.menu_categories for all to authenticated
using (public.has_restaurant_role(restaurant_id,array['owner','manager','editor']::public.restaurant_member_role[]))
with check (public.has_restaurant_role(restaurant_id,array['owner','manager','editor']::public.restaurant_member_role[]));

create policy "available menu items are public" on public.menu_items for select to anon,authenticated
using ((status <> 'hidden' and exists(select 1 from public.restaurants r where r.id=restaurant_id and r.status='published')) or public.is_restaurant_member(restaurant_id));
create policy "restaurant editors manage menu items" on public.menu_items for all to authenticated
using (public.has_restaurant_role(restaurant_id,array['owner','manager','editor']::public.restaurant_member_role[]))
with check (public.has_restaurant_role(restaurant_id,array['owner','manager','editor']::public.restaurant_member_role[]));

-- Public order creation is deliberately disabled until a trusted server endpoint
-- recalculates prices, validates item availability and applies rate limits.
create policy "customers and staff view orders" on public.orders for select to authenticated
using (customer_user_id=(select auth.uid()) or public.has_restaurant_role(restaurant_id,array['owner','manager','editor']::public.restaurant_member_role[]));
create policy "restaurant staff update orders" on public.orders for update to authenticated
using (public.has_restaurant_role(restaurant_id,array['owner','manager','editor']::public.restaurant_member_role[]))
with check (public.has_restaurant_role(restaurant_id,array['owner','manager','editor']::public.restaurant_member_role[]));
-- Public order-item insertion is deliberately disabled with public order creation.
create policy "customers and staff view order items" on public.order_items for select to authenticated
using (exists(select 1 from public.orders o where o.id=order_id and (o.customer_user_id=(select auth.uid()) or public.has_restaurant_role(o.restaurant_id,array['owner','manager','editor']::public.restaurant_member_role[]))));

grant usage on schema public to anon,authenticated;
grant select on public.restaurants,public.menu_categories,public.menu_items to anon,authenticated;
-- Orders and order_items are not writable from the public client yet.
grant select on public.restaurant_members,public.orders,public.order_items to authenticated;
grant insert,update,delete on public.menu_categories,public.menu_items to authenticated;
grant insert,update,delete on public.restaurants,public.restaurant_members to authenticated;
grant update on public.orders to authenticated;


-- Bootstrap the creator's owner membership atomically with restaurant creation.
-- SECURITY DEFINER is narrowly scoped to this trigger only; it is not an RPC endpoint.
create or replace function private.bootstrap_restaurant_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (auth.uid() is null or auth.uid() <> new.owner_user_id) then
    raise exception 'Restaurant owner must match the authenticated user';
  end if;
  insert into public.restaurant_members (restaurant_id, user_id, role)
  values (new.id, new.owner_user_id, 'owner');
  return new;
end;
$$;
revoke all on function private.bootstrap_restaurant_owner() from public, anon, authenticated;
drop trigger if exists restaurants_bootstrap_owner on public.restaurants;
create trigger restaurants_bootstrap_owner after insert on public.restaurants
for each row execute function private.bootstrap_restaurant_owner();

-- Ownership cannot be reassigned through the managers' update policy.
create or replace function private.prevent_restaurant_owner_change()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if new.owner_user_id is distinct from old.owner_user_id then
    raise exception 'Restaurant ownership cannot be changed through this operation';
  end if;
  return new;
end;
$$;
revoke all on function private.prevent_restaurant_owner_change() from public, anon, authenticated;
drop trigger if exists restaurants_owner_immutable on public.restaurants;
create trigger restaurants_owner_immutable before update of owner_user_id on public.restaurants
for each row execute function private.prevent_restaurant_owner_change();

-- Server-controlled timestamps.
create or replace function private.set_updated_at()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function private.set_updated_at() from public, anon, authenticated;
drop trigger if exists restaurants_set_updated_at on public.restaurants;
create trigger restaurants_set_updated_at before update on public.restaurants
for each row execute function private.set_updated_at();
drop trigger if exists menu_items_set_updated_at on public.menu_items;
create trigger menu_items_set_updated_at before update on public.menu_items
for each row execute function private.set_updated_at();

-- The private schema is not part of the client-facing API.
revoke all on schema private from public, anon, authenticated;

alter table public.restaurants
  add constraint restaurants_slug_not_reserved
  check (slug not in ('admin','api','auth','dashboard','login','signup','www','support','help'));

alter table public.restaurants
  add constraint restaurants_brand_primary_hex check (brand_primary ~ '^#[0-9A-Fa-f]{6}$'),
  add constraint restaurants_brand_accent_hex check (brand_accent ~ '^#[0-9A-Fa-f]{6}$'),
  add constraint restaurants_logo_http_url check (logo_url is null or logo_url ~* '^https?://'),
  add constraint restaurants_cover_http_url check (cover_url is null or cover_url ~* '^https?://');
alter table public.menu_items
  add constraint menu_items_image_http_url check (image_url is null or image_url ~* '^https?://');

-- A restaurant must always retain its original owner membership.
create or replace function private.protect_owner_membership()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if old.role = 'owner' then
    raise exception 'The owner membership cannot be removed or downgraded';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke all on function private.protect_owner_membership() from public, anon, authenticated;
drop trigger if exists restaurant_owner_membership_protected on public.restaurant_members;
create trigger restaurant_owner_membership_protected
before update or delete on public.restaurant_members
for each row execute function private.protect_owner_membership();

-- Policy helper functions must bypass RLS only for the narrow membership lookup.
-- This avoids recursive policy evaluation while exposing no membership data.
create or replace function public.is_restaurant_member(target_restaurant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.restaurant_members rm
    where rm.restaurant_id = target_restaurant
      and rm.user_id = (select auth.uid())
  );
$$;

create or replace function public.has_restaurant_role(
  target_restaurant uuid,
  allowed_roles public.restaurant_member_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.restaurant_members rm
    where rm.restaurant_id = target_restaurant
      and rm.user_id = (select auth.uid())
      and rm.role = any(allowed_roles)
  );
$$;

revoke all on function public.is_restaurant_member(uuid) from public;
revoke all on function public.has_restaurant_role(uuid, public.restaurant_member_role[]) from public;
grant execute on function public.is_restaurant_member(uuid) to anon, authenticated;
grant execute on function public.has_restaurant_role(uuid, public.restaurant_member_role[]) to authenticated;

-- Return OLD for deletes and NEW for updates without ambiguous record CASE typing.
create or replace function private.protect_owner_membership()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if old.role = 'owner' then
    raise exception 'The owner membership cannot be removed or downgraded';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
revoke all on function private.protect_owner_membership() from public, anon, authenticated;
