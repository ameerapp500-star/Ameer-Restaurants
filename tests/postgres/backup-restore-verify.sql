-- Validate the restored disposable backup contains the platform schema and smoke-test tenant.
do $$
begin
  if not exists (select 1 from public.restaurants where slug = 'full-chain-test-restaurant' and status = 'draft') then
    raise exception 'Restored backup is missing the draft smoke-test restaurant';
  end if;
  if not exists (select 1 from public.menu_categories c join public.restaurants r on r.id = c.restaurant_id where r.slug = 'full-chain-test-restaurant') then
    raise exception 'Restored backup is missing the tenant menu category';
  end if;
  if not exists (select 1 from public.orders o join public.restaurants r on r.id = o.restaurant_id where r.slug = 'full-chain-test-restaurant') then
    raise exception 'Restored backup is missing the tenant order';
  end if;
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'restaurants' and c.relrowsecurity
  ) then
    raise exception 'Restored backup lost restaurants RLS';
  end if;
  if to_regprocedure('public.platform_admin_usage_snapshot()') is null then
    raise exception 'Restored backup is missing platform usage snapshot function';
  end if;
end
$$;
select 'Disposable backup restore verification passed' as result;
