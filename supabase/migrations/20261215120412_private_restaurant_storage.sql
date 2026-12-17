-- Private, tenant-scoped restaurant media storage.
alter table public.restaurants
  add column if not exists logo_path text,
  add column if not exists cover_path text;
alter table public.menu_items
  add column if not exists image_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('restaurant-assets', 'restaurant-assets', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "restaurant members read own assets" on storage.objects;
create policy "restaurant members read own assets"
on storage.objects for select to authenticated
using (
  bucket_id = 'restaurant-assets'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and public.is_restaurant_member(((storage.foldername(name))[1])::uuid)
);

drop policy if exists "restaurant members upload own assets" on storage.objects;
create policy "restaurant members upload own assets"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'restaurant-assets'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and public.has_restaurant_role(
    ((storage.foldername(name))[1])::uuid,
    array['owner','manager','editor']::public.restaurant_member_role[]
  )
);

drop policy if exists "restaurant members update own assets" on storage.objects;
create policy "restaurant members update own assets"
on storage.objects for update to authenticated
using (
  bucket_id = 'restaurant-assets'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and public.has_restaurant_role(
    ((storage.foldername(name))[1])::uuid,
    array['owner','manager','editor']::public.restaurant_member_role[]
  )
)
with check (
  bucket_id = 'restaurant-assets'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and public.has_restaurant_role(
    ((storage.foldername(name))[1])::uuid,
    array['owner','manager','editor']::public.restaurant_member_role[]
  )
);

drop policy if exists "restaurant members delete own assets" on storage.objects;
create policy "restaurant members delete own assets"
on storage.objects for delete to authenticated
using (
  bucket_id = 'restaurant-assets'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and public.has_restaurant_role(
    ((storage.foldername(name))[1])::uuid,
    array['owner','manager','editor']::public.restaurant_member_role[]
  )
);

alter table public.restaurants
  add constraint restaurant_logo_path_tenant check (logo_path is null or logo_path like id::text || '/%'),
  add constraint restaurant_cover_path_tenant check (cover_path is null or cover_path like id::text || '/%');
alter table public.menu_items
  add constraint menu_item_image_path_tenant check (image_path is null or image_path like restaurant_id::text || '/%');
