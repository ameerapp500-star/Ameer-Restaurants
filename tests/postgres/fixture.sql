-- Minimal isolated PostgreSQL contract fixture for the hardening migration.
-- This is NOT a replacement for applying the full production migration history.
create role authenticated;
create role anon;

create schema auth;
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create type public.restaurant_member_role as enum ('owner', 'manager', 'staff');

create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  name text not null,
  slug text not null unique,
  description text,
  template text not null,
  currency text not null,
  locale text not null,
  brand_primary text not null,
  brand_accent text not null,
  phone text,
  whatsapp text,
  address text,
  status text not null
);

create table public.restaurant_applications (
  id uuid primary key default gen_random_uuid(),
  reviewed_by uuid
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id),
  status text not null default 'pending',
  delivery_fee_minor bigint not null default 0,
  subtotal_minor bigint not null default 0,
  total_minor bigint not null default 0
);

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id),
  status text not null default 'available',
  price_minor bigint not null,
  name text not null
);

create table public.order_items (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id),
  menu_item_id uuid not null references public.menu_items(id),
  item_name_snapshot text not null,
  unit_price_minor bigint not null,
  quantity integer not null,
  line_total_minor bigint not null
);

create or replace function public.has_restaurant_role(
  p_restaurant_id uuid,
  p_roles public.restaurant_member_role[]
)
returns boolean
language sql
stable
as $$
  select
    coalesce(nullif(current_setting('test.allowed_restaurant_id', true), '') = p_restaurant_id::text, false)
    and exists (
      select 1
      from unnest(p_roles) as r(role_name)
      where r.role_name::text = nullif(current_setting('test.member_role', true), '')
    )
$$;
