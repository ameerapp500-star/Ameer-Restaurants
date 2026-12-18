create extension if not exists pg_cron with schema pg_catalog;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'ameer-expire-ended-subscriptions') then
    perform cron.unschedule(jobid)
    from cron.job
    where jobname = 'ameer-expire-ended-subscriptions';
  end if;
end
$$;

select cron.schedule(
  'ameer-expire-ended-subscriptions',
  '*/15 * * * *',
  'select public.platform_expire_ended_subscriptions();'
);
