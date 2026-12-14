-- Every customer order is cash-on-delivery. No online payment collection is enabled.
alter table public.orders
  add column if not exists payment_method text not null default 'cash_on_delivery',
  add column if not exists payment_status text not null default 'unpaid';

alter table public.orders
  drop constraint if exists orders_payment_method_check,
  add constraint orders_payment_method_check
    check (payment_method = 'cash_on_delivery'),
  drop constraint if exists orders_payment_status_check,
  add constraint orders_payment_status_check
    check (payment_status in ('unpaid','paid'));

comment on column public.orders.payment_method is
  'Customer pays the restaurant in cash when the order is delivered. Online payment is not supported.';
comment on column public.orders.payment_status is
  'Defaults to unpaid; may be marked paid by restaurant staff after cash collection.';
