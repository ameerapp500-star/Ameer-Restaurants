create or replace function private.start_restaurant_trial_on_create()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_plan_id uuid;
  v_subscription_id uuid;
  v_start timestamptz := clock_timestamp();
  v_end timestamptz := v_start + interval '7 days';
begin
  select p.id into v_plan_id
  from public.subscription_plans p
  where p.code = 'basic_month' and p.is_active = true
  order by p.created_at asc
  limit 1;

  if v_plan_id is null then
    raise exception 'Default basic monthly plan is not configured';
  end if;

  insert into private.restaurant_subscriptions (
    restaurant_id, plan_id, status, starts_at,
    current_period_start, current_period_end, created_by
  ) values (
    new.id, v_plan_id, 'trialing', v_start,
    v_start, v_end, null
  )
  returning id into v_subscription_id;

  insert into private.subscription_events (
    subscription_id, actor_user_id, event_type,
    previous_status, new_status, details
  ) values (
    v_subscription_id, null, 'created', null, 'trialing',
    jsonb_build_object('source','automatic_restaurant_signup','trial_days',7)
  );

  return new;
end;
$function$;

drop trigger if exists restaurants_start_free_trial on public.restaurants;
create trigger restaurants_start_free_trial
after insert on public.restaurants
for each row execute function private.start_restaurant_trial_on_create();
