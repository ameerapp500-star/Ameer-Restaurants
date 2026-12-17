-- Authenticated dashboard users may read only restaurants they own or belong to.
-- Public storefront data is delivered by the public-storefront Edge Function;
-- authenticated users must not inherit the old global "published" read policy.
drop policy if exists "published restaurants are public" on public.restaurants;

create policy "restaurant owners and members view their restaurants"
on public.restaurants
for select
to authenticated
using (
  owner_user_id = (select auth.uid())
  or public.is_restaurant_member(id)
);

-- Anonymous SELECT was already revoked in 20261215190000_lock_staff_membership_writes.sql.
-- Keep that boundary: public visitors use the validated storefront Edge Function.
