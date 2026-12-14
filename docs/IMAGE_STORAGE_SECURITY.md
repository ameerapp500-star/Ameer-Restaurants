# Restaurant image storage security

## Storage model
- Bucket: `restaurant-assets` (private; never enable public access).
- Object key layout: `<restaurant-uuid>/logo/<uuid>.webp`, `<restaurant-uuid>/cover/<uuid>.webp`, or `<restaurant-uuid>/items/<menu-item-uuid>/<uuid>.webp`.
- Accepted source formats: JPEG, PNG and WebP. Source upload limit: 5 MiB.
- All newly uploaded images are decoded and re-encoded as WebP on the server. The browser prepares a 1600-pixel longest edge image for normal uploads; the server independently caps accepted source images at 3000 pixels per side and 2.6 megapixels, then re-encodes to a 1600-pixel longest edge WebP output (maximum 5 MiB).
- Browser code invokes the `process-restaurant-image` Edge Function. The service-role key remains exclusively in the Edge Function.

## Tenant isolation
- The processor validates the bearer token with Supabase Auth and loads the user's restaurant membership from the database; it does not trust user-editable JWT metadata.
- Owners and managers may upload logos, covers and menu-item images. Editors may upload menu-item images only.
- The processor checks that a menu item belongs to the supplied restaurant before changing its image path.
- Authenticated direct Storage INSERT and UPDATE are disabled by migration `20261215240000_align_storage_staff_permissions.sql`; the service-role processor is the only upload path. Authenticated object deletion remains role-scoped (owners/managers for branding; editors may delete menu-item images). Storage reads remain tenant-scoped.
- Database records store object paths, with database checks requiring each path to begin with its owning restaurant UUID.

## Server-side image processing
- Edge Function: `supabase/functions/process-restaurant-image/index.ts`.
- Required environment variables: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `IMAGE_PROCESSOR_ALLOWED_ORIGIN`.
- `IMAGE_PROCESSOR_ALLOWED_ORIGIN` must be the exact dashboard origin (scheme + hostname, no path or trailing slash). Do not use `*`.
- Request and source byte limits are checked before decoding. JPEG, PNG and WebP dimensions are parsed from the image headers and capped at 3000 pixels per side and 2.6 megapixels before decoding, to reduce the CPU/memory risk in the hosted Edge runtime.
- The decoded image is checked again, resized proportionally when its longest edge exceeds 1600 pixels, and encoded as WebP with fresh output bytes. Original metadata is not copied to the output.
- Hosted Supabase Edge Functions have a 2-second CPU budget; the low pixel cap and fast WebP effort are intended to keep this path bounded, but deployment metrics and real-device uploads must confirm it stays within budget. If the function reaches resource-limit responses, move processing to a dedicated image worker rather than increasing limits blindly.
- A random server-generated object path is uploaded; only after upload succeeds is the restaurant/menu-item row updated. On update failure, the new object is removed. A previous object is removed only when its path matches the expected tenant and asset folder.
- Client-side MIME/signature checks remain usability checks only. The server decoder and normalized output are the security boundary.

## Public delivery
- The `public-storefront` Edge Function reads only published restaurants, visible categories and non-hidden items.
- It signs only object paths beginning with the selected restaurant UUID.
- Signed URLs expire after one hour. The function omits internal storage path columns from its response.
- Legacy externally hosted image URLs remain supported as a fallback for records without a private object path.

## Activation and verification
1. Apply `20261215020000_private_restaurant_storage.sql` after the earlier platform and order migrations, then apply `20261215240000_align_storage_staff_permissions.sql` to disable direct browser uploads/updates and retain scoped deletes.
2. Deploy `process-restaurant-image` and set the three required environment variables above.
3. Deploy `public-storefront` with `STOREFRONT_ALLOWED_ORIGIN` set to the exact frontend origin.
4. Test with separate owner, manager, editor and unrelated accounts: branding uploads must be owner/manager-only; menu image uploads may include editors; unrelated users must be denied.
5. Test malformed, truncated, mismatched MIME/signature, huge-dimension, animated and valid JPEG/PNG/WebP samples. Confirm every accepted output is WebP and dimensions do not exceed the configured limit.
6. Confirm a failed row update cleans up the newly uploaded object and does not delete the previous image.
7. Confirm account A cannot list, read, overwrite or delete account B's objects; confirm signed URLs expire and are refreshed when the storefront is loaded again.

This document describes committed source code and required deployment configuration. It does not mean the migration or Edge Functions have been deployed or runtime-tested on a live Supabase project.
