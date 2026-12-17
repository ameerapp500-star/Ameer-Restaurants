
create table if not exists public.subscription_notifications (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  subscription_id uuid not null references private.restaurant_subscriptions(id) on delete cascade,
  notification_type text not null check (notification_type in ('subscription_3_days','subscription_1_day')),
  period_end timestamptz not null,
  title text not null,
  message text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint subscription_notifications_once_per_period unique (subscription_id, notification_type, period_end)
);

create index if not exists subscription_notifications_restaurant_created_idx
  on public.subscription_notifications (restaurant_id, created_at desc);

alter table public.subscription_notifications enable row level security;

grant select, update on public.subscription_notifications to authenticated;

drop policy if exists "restaurant owners and managers view subscription notifications"
  on public.subscription_notifications;
create policy "restaurant owners and managers view subscription notifications"
  on public.subscription_notifications
  for select to authenticated
  using (public.has_restaurant_role(
    restaurant_id,
    array['owner'::public.restaurant_member_role, 'manager'::public.restaurant_member_role]
  ));

drop policy if exists "restaurant owners and managers mark subscription notifications read"
  on public.subscription_notifications;
create policy "restaurant owners and managers mark subscription notifications read"
  on public.subscription_notifications
  for update to authenticated
  using (public.has_restaurant_role(
    restaurant_id,
    array['owner'::public.restaurant_member_role, 'manager'::public.restaurant_member_role]
  ))
  with check (public.has_restaurant_role(
    restaurant_id,
    array['owner'::public.restaurant_member_role, 'manager'::public.restaurant_member_role]
  ));

create or replace function private.enqueue_subscription_notifications()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_inserted integer := 0;
  v_count integer := 0;
begin
  with due as (
    select s.id as subscription_id, s.restaurant_id, s.current_period_end,
           case
             when s.current_period_end between clock_timestamp() + interval '23 hours'
                                          and clock_timestamp() + interval '25 hours'
               then 'subscription_1_day'
             when s.current_period_end between clock_timestamp() + interval '71 hours'
                                          and clock_timestamp() + interval '73 hours'
               then 'subscription_3_days'
           end as notification_type
    from private.restaurant_subscriptions s
    where s.status in ('trialing','active','past_due')
      and s.current_period_end is not null
      and (
        s.current_period_end between clock_timestamp() + interval '23 hours'
                                 and clock_timestamp() + interval '25 hours'
        or s.current_period_end between clock_timestamp() + interval '71 hours'
                                    and clock_timestamp() + interval '73 hours'
      )
  ),
  inserted as (
    insert into public.subscription_notifications (
      restaurant_id, subscription_id, notification_type, period_end, title, message
    )
    select d.restaurant_id, d.subscription_id, d.notification_type, d.current_period_end,
      case when d.notification_type = 'subscription_1_day'
        then 'اشتراك مطعمك ينتهي غداً'
        else 'باقي 3 أيام على انتهاء الاشتراك'
      end,
      case when d.notification_type = 'subscription_1_day'
        then 'يرجى التواصل مع إدارة المنصة لتجديد الاشتراك وتجنب توقف موقع المطعم.'
        else 'اقترب موعد انتهاء اشتراك مطعمك. يمكنك التواصل مع إدارة المنصة لترتيب التجديد.'
      end
    from due d
    where d.notification_type is not null
    on conflict (subscription_id, notification_type, period_end) do nothing
    returning 1
  )
  select count(*) into v_inserted from inserted;

  return v_inserted;
end;
$function$;

revoke all on function private.enqueue_subscription_notifications() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'ameer-subscription-reminders') then
    perform cron.unschedule(jobid)
    from cron.job
    where jobname = 'ameer-subscription-reminders';
  end if;
end
$$;

select cron.schedule(
  'ameer-subscription-reminders',
  '0 * * * *',
  'select private.enqueue_subscription_notifications();'
);
