do $migration$
declare
  v_definition text;
begin
  select pg_get_functiondef(
    'public.platform_record_subscription_payment(uuid,bigint,text,text,text,text,uuid)'::regprocedure
  ) into v_definition;
  v_definition := replace(
    v_definition,
    'v_start := greatest(clock_timestamp(), coalesce(v_end, clock_timestamp()));',
    'v_start := clock_timestamp();'
  );
  if position('v_start := clock_timestamp();' in v_definition) = 0 then
    raise exception 'Could not update subscription payment period start';
  end if;
  execute v_definition;
end
$migration$;
