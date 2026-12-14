-- Editors may manage menu-item images only.
-- Restaurant branding assets (logo and cover) are owner/manager controlled.
drop policy if exists "restaurant members upload own assets" on storage.objects;
create policy "restaurant members upload permitted assets"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'restaurant-assets'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and (
    public.has_restaurant_role(
      ((storage.foldername(name))[1])::uuid,
      array['owner','manager']::public.restaurant_member_role[]
    )
    or (
      (storage.foldername(name))[2] = 'items'
      and public.has_restaurant_role(
        ((storage.foldername(name))[1])::uuid,
        array['editor']::public.restaurant_member_role[]
      )
    )
  )
);

drop policy if exists "restaurant members update own assets" on storage.objects;
create policy "restaurant members update permitted assets"
on storage.objects for update to authenticated
using (
  bucket_id = 'restaurant-assets'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and (
    public.has_restaurant_role(
      ((storage.foldername(name))[1])::uuid,
      array['owner','manager']::public.restaurant_member_role[]
    )
    or (
      (storage.foldername(name))[2] = 'items'
      and public.has_restaurant_role(
        ((storage.foldername(name))[1])::uuid,
        array['editor']::public.restaurant_member_role[]
      )
    )
  )
)
with check (
  bucket_id = 'restaurant-assets'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and (
    public.has_restaurant_role(
      ((storage.foldername(name))[1])::uuid,
      array['owner','manager']::public.restaurant_member_role[]
    )
    or (
      (storage.foldername(name))[2] = 'items'
      and public.has_restaurant_role(
        ((storage.foldername(name))[1])::uuid,
        array['editor']::public.restaurant_member_role[]
      )
    )
  )
);

drop policy if exists "restaurant members delete own assets" on storage.objects;
create policy "restaurant members delete permitted assets"
on storage.objects for delete to authenticated
using (
  bucket_id = 'restaurant-assets'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and (
    public.has_restaurant_role(
      ((storage.foldername(name))[1])::uuid,
      array['owner','manager']::public.restaurant_member_role[]
    )
    or (
      (storage.foldername(name))[2] = 'items'
      and public.has_restaurant_role(
        ((storage.foldername(name))[1])::uuid,
        array['editor']::public.restaurant_member_role[]
      )
    )
  )
);
