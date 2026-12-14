-- Tenant-owned custom domain registry with server-side plan gating.
create table if not exists public.restaurant_domains (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null unique references public.restaurants(id) on delete cascade,
  hostname text not null unique,
  status text not null default 'pending_verification'
    check (status in ('pending_verification','verified')),
  verification_token text not null unique,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    hostname = lower(hostname)
    and length(hostname) between 4 and 253
    and hostname ~ '^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'
  ),
  check ((status = 'verified') = (verified_at is not null))
);

create index if not exists restaurant_domains_status_idx
  on public.restaurant_domains(status, updated_at desc);

alter table public.restaurant_domains enable row level security;
revoke all on public.restaurant_domains from public, anon, authenticated;
grant select on public.restaurant_domains to authenticated;
create policy "Restaurant owners can view their domain"
  on public.restaurant_domains for select to authenticated
  using (public.has_restaurant_role(restaurant_id, array['owner']::public.restaurant_member_role[]));

create or replace function public.register_my_restaurant_domain(
  p_restaurant_id uuid,
  p_hostname text
)
returns table (
  domain_id uuid,
  hostname text,
  status text,
  verification_name text,
  verification_value text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hostname text;
  v_token text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if not public.has_restaurant_role(p_restaurant_id, array['owner']::public.restaurant_member_role[]) then
    raise exception 'Restaurant owner access required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_restaurant_id::text, 0));

  v_hostname := lower(trim(p_hostname));
  if v_hostname is null or length(v_hostname) > 253
     or v_hostname !~ '^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'
     or v_hostname in ('localhost','example.com','example.net','example.org') then
    raise exception 'Enter a valid domain name without https, path, port, or wildcard';
  end if;

  if not exists (
    select 1
    from private.restaurant_subscriptions s
    join public.subscription_plans p on p.id = s.plan_id
    where s.restaurant_id = p_restaurant_id
      and s.status in ('trialing','active')
      and (s.current_period_end is null or s.current_period_end > now())
      and p.custom_domain_enabled = true
  ) then
    raise exception 'Your current subscription plan does not include a custom domain';
  end if;

  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.restaurant_domains as rd
    (restaurant_id, hostname, status, verification_token, verified_at, updated_at)
  values
    (p_restaurant_id, v_hostname, 'pending_verification', v_token, null, now())
  on conflict (restaurant_id) do update
    set hostname = excluded.hostname,
        status = 'pending_verification',
        verification_token = excluded.verification_token,
        verified_at = null,
        updated_at = now()
  returning rd.id, rd.hostname, rd.status, rd.verification_token
    into domain_id, hostname, status, verification_value;

  verification_name := '_ameer-verify.' || hostname;
  return next;
exception
  when unique_violation then
    raise exception 'This domain is already registered to another restaurant';
end;
$$;
revoke all on function public.register_my_restaurant_domain(uuid,text) from public, anon;
grant execute on function public.register_my_restaurant_domain(uuid,text) to authenticated;

create or replace function public.mark_restaurant_domain_verified(p_restaurant_id uuid, p_domain_id uuid, p_hostname text, p_verification_token text)
returns table (domain_id uuid, hostname text, status text, verified_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- EXECUTE is granted exclusively to service_role below.
  return query
  update public.restaurant_domains d
  set status = 'verified', verified_at = now(), updated_at = now()
  where d.restaurant_id = p_restaurant_id
    and d.id = p_domain_id
    and d.hostname = lower(p_hostname)
    and d.verification_token = p_verification_token
    and d.status = 'pending_verification'
    and exists (
      select 1
      from private.restaurant_subscriptions s
      join public.subscription_plans p on p.id = s.plan_id
      where s.restaurant_id = d.restaurant_id
        and s.status in ('trialing','active')
        and (s.current_period_end is null or s.current_period_end > now())
        and p.custom_domain_enabled = true
    )
  returning d.id, d.hostname, d.status, d.verified_at;
end;
$$;
revoke all on function public.mark_restaurant_domain_verified(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.mark_restaurant_domain_verified(uuid,uuid,text,text) to service_role;
