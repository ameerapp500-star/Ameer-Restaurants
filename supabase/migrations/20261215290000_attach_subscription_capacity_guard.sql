-- Attach the capacity validator to subscription writes.
-- The validator itself was defined in 20261215270000_guard_plan_limit_reductions.sql,
-- but without this trigger it would never run for new or changed subscriptions.
drop trigger if exists subscription_plan_capacity_guard on private.restaurant_subscriptions;
create trigger subscription_plan_capacity_guard
before insert or update of plan_id, status
on private.restaurant_subscriptions
for each row
execute function private.validate_subscription_plan_capacity();
