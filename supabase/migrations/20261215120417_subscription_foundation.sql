-- Subscription foundation. Prices and payment providers are intentionally not preset.
create table if not exists public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9_-]{1,39}$'),
  name text not null check (char_length(trim(name)) between 2 and 80),
  description text not null default '',
  billing_interval text not null check (billing_interval in ('month','year')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  price_minor bigint not null check (price_minor >= 0),
  max_menu_items integer check (max_menu_items is null or max_menu_items >= 0),
  max_staff integer check (max_staff is null or max_staff >= 0),
  custom_domain_enabled boolean not null default false,
  features jsonb not null default '[]'::jsonb check (jsonb_typeof(features) = 'array'),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists subscription_plans_active_sort_idx
  on public.subscription_plans(is_active, sort_order, created_at);

create table if not exists private.restaurant_subscriptions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete restrict,
  plan_id uuid not null references public.subscription_plans(id) on delete restrict,
  status text not null check (status in ('trialing','active','past_due','cancelled','expired')),
  starts_at timestamptz not null default now(),
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  external_customer_id text,
  external_subscription_id text unique,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (current_period_end is null or current_period_end > current_period_start)
);
create unique index if not exists one_current_subscription_per_restaurant
  on private.restaurant_subscriptions(restaurant_id)
  where status in ('trialing','active','past_due');

create table if not exists private.subscription_events (
  id bigint generated always as identity primary key,
  subscription_id uuid not null references private.restaurant_subscriptions(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('created','activated','renewed','payment_failed','cancelled','expired','plan_changed')),
  previous_status text,
  new_status text,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

alter table public.subscription_plans enable row level security;
alter table private.restaurant_subscriptions enable row level security;
alter table private.subscription_events enable row level security;
revoke all on public.subscription_plans from anon, authenticated;
grant select on public.subscription_plans to anon, authenticated;
create policy "Public can view active subscription plans"
  on public.subscription_plans for select
  to anon, authenticated
  using (is_active = true);
revoke all on private.restaurant_subscriptions, private.subscription_events from public, anon, authenticated;

-- Service-role-only assignment/status change. Payment confirmation must be performed
-- by a trusted server-side provider webhook before calling this function.
create or replace function public.platform_set_restaurant_subscription(
  p_restaurant_id uuid,
  p_plan_id uuid,
  p_status text,
  p_period_start timestamptz,
  p_period_end timestamptz,
  p_actor_user_id uuid,
  p_event_type text default 'created',
  p_details jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_previous text;
begin
  if p_status not in ('trialing','active','past_due','cancelled','expired') then
    raise exception 'Invalid subscription status';
  end if;
  if p_event_type not in ('created','activated','renewed','payment_failed','cancelled','expired','plan_changed') then
    raise exception 'Invalid subscription event';
  end if;
  if not exists (select 1 from private.platform_admins a where a.user_id = p_actor_user_id) then
    raise exception 'Platform administrator access required';
  end if;
  if not exists (select 1 from public.restaurants r where r.id = p_restaurant_id) then
    raise exception 'Restaurant not found';
  end if;
  if not exists (select 1 from public.subscription_plans p where p.id = p_plan_id) then
    raise exception 'Subscription plan not found';
  end if;
  if p_period_end is not null and p_period_end <= p_period_start then
    raise exception 'Invalid billing period';
  end if;

  select s.id, s.status into v_id, v_previous
  from private.restaurant_subscriptions s
  where s.restaurant_id = p_restaurant_id
    and s.status in ('trialing','active','past_due')
  for update;

  if v_id is null then
    insert into private.restaurant_subscriptions
      (restaurant_id, plan_id, status, starts_at, current_period_start, current_period_end, created_by)
    values
      (p_restaurant_id, p_plan_id, p_status, p_period_start, p_period_start, p_period_end, p_actor_user_id)
    returning id into v_id;
  else
    update private.restaurant_subscriptions
    set plan_id = p_plan_id, status = p_status,
        current_period_start = p_period_start, current_period_end = p_period_end,
        updated_at = now()
    where id = v_id;
  end if;

  insert into private.subscription_events
    (subscription_id, actor_user_id, event_type, previous_status, new_status, details)
  values
    (v_id, p_actor_user_id, p_event_type, v_previous, p_status,
     coalesce(p_details, '{}'::jsonb));
  return v_id;
end;
$$;
revoke all on function public.platform_set_restaurant_subscription(uuid,uuid,text,timestamptz,timestamptz,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.platform_set_restaurant_subscription(uuid,uuid,text,timestamptz,timestamptz,uuid,text,jsonb) to service_role;

create or replace function public.platform_list_subscription_overview()
returns table (
  subscription_id uuid,
  restaurant_id uuid,
  restaurant_name text,
  restaurant_slug text,
  plan_id uuid,
  plan_name text,
  status text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, r.id, r.name, r.slug, p.id, p.name, s.status,
         s.current_period_start, s.current_period_end, s.cancel_at_period_end
  from private.restaurant_subscriptions s
  join public.restaurants r on r.id = s.restaurant_id
  join public.subscription_plans p on p.id = s.plan_id
  order by s.created_at desc
  limit 500;
$$;
revoke all on function public.platform_list_subscription_overview() from public, anon, authenticated;
grant execute on function public.platform_list_subscription_overview() to service_role;
