-- Enforce the single Ameer Signature storefront template at the database boundary.
-- Normalize any legacy rows before tightening the constraint.
update public.restaurants
set template = 'signature'
where template is distinct from 'signature';

alter table public.restaurants
  drop constraint if exists restaurants_template_check;

alter table public.restaurants
  add constraint restaurants_template_check
  check (template = 'signature');

comment on column public.restaurants.template is
  'Only the Ameer Signature storefront template is supported.';
