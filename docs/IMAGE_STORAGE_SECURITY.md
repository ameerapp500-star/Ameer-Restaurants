# Restaurant image storage security

## Storage model
- Bucket: `restaurant-assets` (private; never enable public access).
- Object key layout: `<restaurant-uuid>/logo/<uuid>.<ext>`, `<restaurant-uuid>/cover/<uuid>.<ext>`, or `<restaurant-uuid>/items/<menu-item-uuid>/<uuid>.<ext>`.
- Accepted content types: JPEG, PNG and WebP. Upload limit: 5 MiB.
- Browser code uses only the authenticated Supabase client and never receives a service-role key.

## Tenant isolation
- Storage object policies require the first path segment to be a restaurant UUID and verify membership through the database role helpers.
- Upload/update/delete policies allow owners and managers to manage branding and menu images; editors are limited to the `items/` folder. Migration `20261215240000_align_storage_staff_permissions.sql` enforces this role split.
- Restaurant and menu-item records store object paths, with database checks requiring each path to begin with its owning restaurant UUID.
- Menu item updates are additionally constrained by both item ID and restaurant ID in the client service.

## Upload validation boundary

- The browser currently checks the declared MIME type, file size and a short file-signature prefix before upload. These checks improve user feedback but are client-side and can be bypassed by a modified client.
- The Storage bucket's allowed MIME types and size limit are additional controls over upload metadata and object size; they do not decode the file or prove that its bytes are a safe, valid image.
- There is currently no server-side image decoder/re-encoder or malware/content scanner in this repository. Do not describe the existing upload path as server-side content validation.
- Before treating arbitrary customer uploads as production-hardened, add a trusted server-side image-processing path that decodes supported formats, enforces pixel/dimension limits, re-encodes to a known-safe format, and stores only the normalized output. Keep service-role credentials exclusively on the server.
- Until that work is implemented and tested, treat the browser signature check as a convenience check, not a security boundary.

## Public delivery
- The `public-storefront` Edge Function reads only published restaurants, visible categories and non-hidden items.
- It signs only object paths beginning with the selected restaurant UUID.
- Signed URLs expire after one hour. The function omits internal storage path columns from its response.
- Legacy externally hosted image URLs remain supported as a fallback.

## Activation and verification
1. Apply `20261215020000_private_restaurant_storage.sql` after the earlier platform and order migrations, then apply `20261215240000_align_storage_staff_permissions.sql` to enforce the owner/manager/editor asset-role split.
2. Deploy `supabase/functions/public-storefront` with the standard Supabase environment variables and set `STOREFRONT_ALLOWED_ORIGIN`.
3. Verify upload, replacement and removal using two separate restaurant accounts.
4. Confirm account A cannot list, read, overwrite or delete account B's objects.
5. Confirm an unpublished restaurant and hidden menu items are never returned publicly.
6. Confirm signed URLs expire and are refreshed when the storefront is loaded again.

This document describes committed source code. It does not mean the migration or Edge Function has been deployed to a live Supabase project.
