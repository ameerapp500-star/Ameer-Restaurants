-- Read-only platform usage snapshot for the verified platform administrator Edge Function.
-- No tenant business data is returned. Provider egress and quotas stay unavailable
-- until an authorized provider metrics API is configured.

-- Defense in depth: these private tables are accessed only by postgres-owned
-- SECURITY DEFINER RPCs or the service_role (BYPASSRLS); browser roles have no grants.
alter table private.order_rate_limits enable row level security;
alter table private.restaurant_staff_invitations enable row level security;
create or replace function public.platform_admin_usage_snapshot()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'collected_at', pg_catalog.statement_timestamp(),
    'database_bytes', pg_catalog.pg_database_size(pg_catalog.current_database()),
    'public_tables_bytes', coalesce((
      select sum(pg_catalog.pg_total_relation_size(
        pg_catalog.format('%I.%I', t.schemaname, t.tablename)::pg_catalog.regclass
      ))::bigint from pg_catalog.pg_tables t where t.schemaname = 'public'
    ), 0),
    'storage_bytes', coalesce((
      select sum(case when o.metadata->>'size' ~ '^[0-9]+$'
        then (o.metadata->>'size')::bigint else 0 end)
      from storage.objects o where o.bucket_id = 'restaurant-assets'
    ), 0),
    'storage_objects', (
      select count(*)::bigint from storage.objects o where o.bucket_id = 'restaurant-assets'
    )
  );
$$;
revoke all on function public.platform_admin_usage_snapshot() from public, anon, authenticated;
grant execute on function public.platform_admin_usage_snapshot() to service_role;
comment on function public.platform_admin_usage_snapshot() is
  'Read-only aggregate usage for the service-role-only platform admin metrics endpoint.';
