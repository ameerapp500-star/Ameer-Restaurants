-- Add covering indexes for foreign keys flagged by the Supabase performance linter.
-- These indexes are additive and do not change application data or access policies.
create index if not exists platform_admin_audit_actor_user_id_idx
  on private.platform_admin_audit(actor_user_id);
create index if not exists platform_admin_audit_restaurant_id_idx
  on private.platform_admin_audit(restaurant_id);
create index if not exists platform_admins_created_by_idx
  on private.platform_admins(created_by);
create index if not exists restaurant_staff_invitations_accepted_user_id_idx
  on private.restaurant_staff_invitations(accepted_user_id);
create index if not exists restaurant_staff_invitations_invited_by_idx
  on private.restaurant_staff_invitations(invited_by);
create index if not exists restaurant_subscriptions_created_by_idx
  on private.restaurant_subscriptions(created_by);
create index if not exists restaurant_subscriptions_plan_id_idx
  on private.restaurant_subscriptions(plan_id);
create index if not exists subscription_events_actor_user_id_idx
  on private.subscription_events(actor_user_id);
create index if not exists subscription_events_subscription_id_idx
  on private.subscription_events(subscription_id);
create index if not exists subscription_payments_received_by_idx
  on private.subscription_payments(received_by);
create index if not exists subscription_payments_subscription_id_idx
  on private.subscription_payments(subscription_id);
create index if not exists order_items_menu_item_id_idx
  on public.order_items(menu_item_id);
create index if not exists orders_customer_user_id_idx
  on public.orders(customer_user_id);
