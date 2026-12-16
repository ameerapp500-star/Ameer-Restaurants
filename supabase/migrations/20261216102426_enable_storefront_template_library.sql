-- Enable the supported Ameer storefront template library without changing any restaurant data.
alter table public.restaurants
  drop constraint if exists restaurants_template_check;

alter table public.restaurants
  add constraint restaurants_template_check
  check (template in ('signature','minimal','vibrant','modern','classic','luxury','rustic','fresh'));

comment on column public.restaurants.template is
  'Supported storefront template id: signature, minimal, vibrant, modern, classic, luxury, rustic, or fresh.';
