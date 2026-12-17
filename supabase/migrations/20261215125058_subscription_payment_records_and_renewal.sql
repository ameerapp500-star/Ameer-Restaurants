
create table if not exists private.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references private.restaurant_subscriptions(id) on delete restrict,
  restaurant_id uuid not null references public.restaurants(id) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency in ('IQD','USD','SAR','AED','KWD','EUR')),
  payment_method text not null check (payment_method in ('cash','bank_transfer','zaincash','other')),
  reference text,
  notes text,
  received_at timestamptz not null default clock_timestamp(),
  received_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default clock_timestamp()
);

create index if not exists subscription_payments_received_at_idx
  on private.subscription_payments (received_at desc);
create index if not exists subscription_payments_restaurant_idx
  on private.subscription_payments (restaurant_id, received_at desc);

alter table private.subscription_payments enable row level security;
revoke all on private.subscription_payments from public, anon, authenticated;

create or replace function public.platform_record_subscription_payment(
  p_subscription_id uuid,
  p_amount_minor bigint,
  p_currency text,
  p_payment_method text,
  p_reference text,
  p_notes text,
  p_actor_user_id uuid
)
returns table (
  payment_id uuid,
  subscription_id uuid,
  restaurant_id uuid,
  status text,
  current_period_start timestamptz,
  current_period_end timestamptz
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_restaurant_id uuid;
  v_plan_id uuid;
  v_status text;
  v_end timestamptz;
  v_plan_price bigint;
  v_plan_currency text;
  v_interval text;
  v_start timestamptz;
  v_new_end timestamptz;
  v_payment_id uuid;
begin
  if not exists (
    select 1 from private.platform_admins a where a.user_id = p_actor_user_id
  ) then
    raise exception 'Platform administrator access required';
  end if;
  if p_subscription_id is null or p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'Payment amount and subscription are required';
  end if;
  if p_currency not in ('IQD','USD','SAR','AED','KWD','EUR') then
    raise exception 'Unsupported payment currency';
  end if;
  if p_payment_method not in ('cash','bank_transfer','zaincash','other') then
    raise exception 'Unsupported payment method';
  end if;
  if p_reference is not null and length(trim(p_reference)) > 120 then
    raise exception 'Payment reference is too long';
  end if;
  if p_notes is not null and length(trim(p_notes)) > 500 then
    raise exception 'Payment notes are too long';
  end if;

  select s.restaurant_id, s.plan_id, s.status, s.current_period_end,
         p.price_minor, p.currency, p.billing_interval
    into v_restaurant_id, v_plan_id, v_status, v_end,
         v_plan_price, v_plan_currency, v_interval
  from private.restaurant_subscriptions s
  join public.subscription_plans p on p.id = s.plan_id
  where s.id = p_subscription_id;

  if v_restaurant_id is null then
    raise exception 'Subscription not found';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_restaurant_id::text, 0));

  select s.status, s.current_period_end
    into v_status, v_end
  from private.restaurant_subscriptions s
  where s.id = p_subscription_id
  for update;

  if v_status not in ('trialing','active','past_due','expired') then
    raise exception 'This subscription cannot be renewed';
  end if;
  if p_currency <> v_plan_currency or p_amount_minor <> v_plan_price then
    raise exception 'Payment amount and currency must match the selected plan price';
  end if;

  v_start := greatest(clock_timestamp(), coalesce(v_end, clock_timestamp()));
  v_new_end := case
    when v_interval = 'year' then v_start + interval '1 year'
    else v_start + interval '1 month'
  end;

  insert into private.subscription_payments (
    subscription_id, restaurant_id, amount_minor, currency,
    payment_method, reference, notes, received_by
  ) values (
    p_subscription_id, v_restaurant_id, p_amount_minor, p_currency,
    p_payment_method, nullif(trim(coalesce(p_reference,'')), ''),
    nullif(trim(coalesce(p_notes,'')), ''), p_actor_user_id
  ) returning id into v_payment_id;

  update private.restaurant_subscriptions
  set status = 'active',
      starts_at = coalesce(starts_at, v_start),
      current_period_start = v_start,
      current_period_end = v_new_end,
      cancel_at_period_end = false,
      updated_at = clock_timestamp()
  where id = p_subscription_id;

  insert into private.subscription_events (
    subscription_id, actor_user_id, event_type,
    previous_status, new_status, details
  ) values (
    p_subscription_id, p_actor_user_id, 'payment_received',
    v_status, 'active',
    jsonb_build_object(
      'payment_id', v_payment_id,
      'amount_minor', p_amount_minor,
      'currency', p_currency,
      'payment_method', p_payment_method,
      'reference', nullif(trim(coalesce(p_reference,'')), ''),
      'period_start', v_start,
      'period_end', v_new_end
    )
  );

  return query select v_payment_id, p_subscription_id, v_restaurant_id,
                      'active'::text, v_start, v_new_end;
end;
$function$;

revoke all on function public.platform_record_subscription_payment(uuid,bigint,text,text,text,text,uuid) from public, anon, authenticated;
grant execute on function public.platform_record_subscription_payment(uuid,bigint,text,text,text,text,uuid) to service_role;

create or replace function public.platform_list_subscription_payments()
returns table (
  payment_id uuid,
  subscription_id uuid,
  restaurant_id uuid,
  restaurant_name text,
  amount_minor bigint,
  currency text,
  payment_method text,
  reference text,
  notes text,
  received_at timestamptz,
  received_by uuid
)
language sql
stable
security definer
set search_path = ''
as $function$
  select p.id, p.subscription_id, p.restaurant_id, r.name,
         p.amount_minor, p.currency, p.payment_method,
         p.reference, p.notes, p.received_at, p.received_by
  from private.subscription_payments p
  join public.restaurants r on r.id = p.restaurant_id
  order by p.received_at desc
  limit 200;
$function$;

revoke all on function public.platform_list_subscription_payments() from public, anon, authenticated;
grant execute on function public.platform_list_subscription_payments() to service_role;
