alter table private.subscription_events
  drop constraint if exists subscription_events_event_type_check;
alter table private.subscription_events
  add constraint subscription_events_event_type_check
  check (event_type = any (array[
    'created','activated','renewed','payment_received',
    'payment_failed','cancelled','expired','plan_changed'
  ]::text[]));
