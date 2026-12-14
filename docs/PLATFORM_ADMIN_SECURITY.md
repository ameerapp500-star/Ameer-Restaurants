# Platform administrator access

## Route and responsibilities
- Admin console: `/platform-admin`.
- Restaurant owners continue to use `/dashboard`; platform administration is a separate route and role.
- Current overview: restaurant totals by status, total orders, and the latest 100 restaurant records.
- Moderation actions: suspend a restaurant, or restore a suspended restaurant to draft. Restoring never republishes a site automatically.
- Recent audit feed: latest 30 moderation operations with actor, restaurant and before/after status.

## Authorization model
- Platform administrator IDs live in `private.platform_admins`, not in user-editable Auth metadata.
- The browser cannot read or write the administrator table.
- `is_current_platform_admin()` accepts no user ID parameter and checks only the caller's `auth.uid()`.
- The Edge Function validates the bearer token with Supabase Auth, then checks the database-backed administrator role.
- Service-role credentials exist only inside the Edge Function environment.
- `platform_admin_set_restaurant_status` is executable only by `service_role`; it verifies the actor is registered as an administrator, locks the restaurant row, changes status and writes the audit record in one transaction.
- Audit records are stored in `private.platform_admin_audit` and are not exposed to browser roles.

## First administrator bootstrap
1. Create the intended administrator account through the normal `/dashboard` sign-up flow and complete email confirmation if enabled.
2. In the dedicated Ameer Restaurants Supabase project's SQL Editor, run the following after replacing the email with the exact account email:

```sql
insert into private.platform_admins (user_id)
select id from auth.users
where email = lower('YOUR_ADMIN_LOGIN_EMAIL')
on conflict (user_id) do nothing;
```

3. Confirm one row was inserted. Do not add administrator privileges through user metadata or browser code.
4. Sign in at `/platform-admin` using that account.

## Deployment
Deploy `supabase/functions/platform-admin` and configure:
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-side secret only)
- `PLATFORM_ADMIN_ALLOWED_ORIGIN` set to the exact HTTPS origin of the deployed frontend, without a trailing slash.

The frontend must use the same dedicated project's `VITE_SUPABASE_URL` and publishable/anon key.

## Verification checklist
- An ordinary signed-in restaurant owner receives HTTP 403 from the admin Edge Function.
- A signed-out request receives HTTP 401.
- An authorized administrator can view aggregate counts and the latest 100 restaurants.
- Suspending a published restaurant prevents the public storefront and guest checkout from serving it.
- Restoring a suspended restaurant sets it to draft, not published.
- Each successful status change creates exactly one audit row with actor, previous status and new status.
- Direct browser reads/writes to both private administrator tables are denied.
- No service-role secret appears in frontend files, repository secrets committed to Git, or browser network responses.

This is committed implementation guidance. It does not mean a live Supabase project has been configured, migrations applied, or the Edge Function deployed.