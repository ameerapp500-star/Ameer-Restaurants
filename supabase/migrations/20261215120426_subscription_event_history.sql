create or replace function public.platform_list_subscription_events()
returns table (
  event_id bigint,
  subscription_id uuid,
  restaurant_name text,
  event_type text,
  previous_status text,
  new_status text,
  details jsonb,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.subscription_id, r.name, e.event_type,
         e.previous_status, e.new_status, e.details, e.created_at
  from private.subscription_events e
  join private.restaurant_subscriptions s on s.id = e.subscription_id
  join public.restaurants r on r.id = s.restaurant_id
  order by e.created_at desc
  limit 100;
$$;
revoke all on function public.platform_list_subscription_events() from public, anon, authenticated;
grant execute on function public.platform_list_subscription_events() to service_role;
