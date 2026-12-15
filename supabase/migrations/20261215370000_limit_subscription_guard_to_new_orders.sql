-- Subscription entitlement is required to create new orders, not to maintain existing ones.
-- Historical orders must remain manageable after a restaurant subscription expires.
-- The earlier atomic guard accidentally included UPDATE OF restaurant_id, which also
-- ran on status-only updates and blocked owners/managers from completing old orders.
drop trigger if exists orders_require_current_subscription on public.orders;

create trigger orders_require_current_subscription
before insert on public.orders
for each row
execute function private.require_current_subscription_for_order();

comment on trigger orders_require_current_subscription on public.orders is
  'Checks current subscription only when inserting a new order; existing orders remain manageable after expiry.';
