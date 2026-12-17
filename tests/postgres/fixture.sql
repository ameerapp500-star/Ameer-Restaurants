-- Isolated contract fixture aligned to the live public table columns,
-- enum values, and constraints inspected in the Ameer Restaurants Supabase project.
-- The owner-bootstrap trigger and restaurant membership authorization helper are
-- modeled from the live project. Subscription/trial lifecycle triggers and unrelated
-- platform tables are intentionally not recreated; this is not the complete migration history.

create role authenticated;
create role anon;

create schema auth;
create schema private;
create table auth.users (id uuid primary key);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create type public.restaurant_member_role as enum ('owner', 'manager', 'editor');
create type public.restaurant_status as enum ('draft', 'published', 'suspended');
create type public.menu_item_status as enum ('available', 'sold_out', 'hidden', 'coming_soon');
create type public.order_status as enum ('new', 'confirmed', 'preparing', 'ready', 'completed', 'cancelled');

create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  slug text not null unique check (
    slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 3 and 60
  ),
  name text not null check (length(trim(name)) between 2 and 100),
  description text not null default '',
  logo_url text,
  cover_url text,
  template text not null default 'signature',
  brand_primary text not null default '#24211c' check (brand_primary ~ '^#[0-9A-Fa-f]{6}$'),
  brand_accent text not null default '#c7a36b' check (brand_accent ~ '^#[0-9A-Fa-f]{6}$'),
  currency text not null default 'IQD' check (currency ~ '^[A-Z]{3}$'),
  locale text not null default 'ar',
  phone text,
  whatsapp text,
  address text,
  status public.restaurant_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  logo_path text,
  cover_path text,
  constraint restaurants_slug_not_reserved check (
    slug <> all (array['admin','api','auth','dashboard','login','signup','www','support','help'])
  ),
  constraint restaurants_template_check check (
    template = any (array['signature','minimal','vibrant','modern','classic','luxury','rustic','fresh'])
  )
);

create table public.restaurant_members (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.restaurant_member_role not null default 'editor',
  created_at timestamptz not null default now(),
  primary key (restaurant_id, user_id)
);

create or replace function private.bootstrap_restaurant_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $bootstrap$
begin
  if auth.uid() is null or auth.uid() <> new.owner_user_id then
    raise exception 'Restaurant owner must match the authenticated user';
  end if;
  insert into public.restaurant_members (restaurant_id, user_id, role)
  values (new.id, new.owner_user_id, 'owner');
  return new;
end;
$bootstrap$;

create trigger restaurants_bootstrap_owner
  after insert on public.restaurants
  for each row execute function private.bootstrap_restaurant_owner();

create table public.restaurant_applications (
  id uuid primary key default gen_random_uuid(),
  reviewed_by uuid
);

create table public.menu_categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  description text not null default '',
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  unique (restaurant_id, id)
);

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  category_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 100),
  description text not null default '',
  image_url text,
  price_minor bigint not null check (price_minor >= 0),
  currency text not null default 'IQD' check (currency ~ '^[A-Z]{3}$'),
  status public.menu_item_status not null default 'available',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  image_path text,
  constraint menu_item_category_same_restaurant
    foreign key (restaurant_id, category_id)
    references public.menu_categories(restaurant_id, id) on delete cascade
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete restrict,
  customer_user_id uuid,
  customer_name text not null check (length(trim(customer_name)) between 2 and 100),
  customer_phone text not null check (length(trim(customer_phone)) between 5 and 30),
  delivery_address text not null default '',
  notes text not null default '',
  status public.order_status not null default 'new',
  currency text not null default 'IQD' check (currency ~ '^[A-Z]{3}$'),
  subtotal_minor bigint not null default 0 check (subtotal_minor >= 0),
  delivery_fee_minor bigint not null default 0 check (delivery_fee_minor >= 0),
  total_minor bigint not null default 0 check (total_minor >= 0),
  created_at timestamptz not null default now(),
  payment_method text not null default 'cash_on_delivery' check (payment_method = 'cash_on_delivery'),
  payment_status text not null default 'unpaid' check (payment_status = any (array['unpaid','paid'])),
  idempotency_key uuid,
  request_fingerprint text
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  menu_item_id uuid references public.menu_items(id) on delete set null,
  item_name_snapshot text not null,
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  quantity integer not null check (quantity between 1 and 50),
  line_total_minor bigint not null check (line_total_minor >= 0)
);

create or replace function public.has_restaurant_role(
  p_restaurant_id uuid,
  p_roles public.restaurant_member_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $has_role$
  select exists (
    select 1
    from public.restaurant_members m
    where m.restaurant_id = p_restaurant_id
      and m.user_id = auth.uid()
      and m.role = any (p_roles)
  )
$has_role$;
