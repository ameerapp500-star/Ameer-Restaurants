-- Expose the custom-domain entitlement in the owner-scoped dashboard summary.
drop function if exists public.my_restaurant_subscription_status();
create function public.my_restaurant_subscription_status()
returns table (
  restaurant_id uuid,
  restaurant_name text,
  plan_name text,
  subscription_status text,
  current_period_end timestamptz,
  cancel_at_period_end boolean,
  max_menu_items integer,
  max_staff integer,
  custom_domain_enabled boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.name, p.name,
         case when s.status in ('trialing','active','past_due')
                   and s.current_period_end is not null and s.current_period_end <= now()
              then 'expired' else s.status end,
         s.current_period_end, coalesce(s.cancel_at_period_end, false),
         p.max_menu_items, p.max_staff,
         coalesce(p.custom_domain_enabled, false)
           and s.status in ('trialing','active')
           and (s.current_period_end is null or s.current_period_end > now())
  from public.restaurant_members m
  join public.restaurants r on r.id = m.restaurant_id
  left join lateral (
    select rs.plan_id, rs.status, rs.current_period_end, rs.cancel_at_period_end
    from private.restaurant_subscriptions rs
    where rs.restaurant_id = r.id
    order by rs.created_at desc
    limit 1
  ) s on true
  left join public.subscription_plans p on p.id = s.plan_id
  where m.user_id = auth.uid()
  order by r.created_at desc;
$$;
revoke all on function public.my_restaurant_subscription_status() from public, anon;
grant execute on function public.my_restaurant_subscription_status() to authenticated;
