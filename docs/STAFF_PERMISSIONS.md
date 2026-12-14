# Restaurant staff permissions

## Role matrix

| Capability | Owner | Manager | Editor |
|---|---:|---:|---:|
| Edit restaurant profile and brand | Yes | Yes | No |
| Manage menu categories and items | Yes | Yes | Yes |
| View restaurant orders | Yes | Yes | Yes |
| Change order status | Yes | Yes | No |
| Publish or unpublish storefront | Yes | Yes | No |
| Register or verify custom domain | Yes | No | No |
| Manage staff memberships | Yes | No | No |
| Transfer original ownership | No | No | No |

## Enforcement

- Dashboard tabs and actions are filtered using the authenticated user's restaurant_members.role.
- Row Level Security remains the authority; hiding a control in the browser is not treated as security.
- Order updates are limited by database policy to owners and managers.
- Authenticated clients receive column-level UPDATE permission for orders.status only. They cannot use the normal client API to edit customer details, order totals, delivery fees, or timestamps.
- Editors can read order information but cannot update an order.
- Membership listing, role changes and removal are exposed through owner-only RPCs that verify the authenticated owner in the database. Direct INSERT/UPDATE/DELETE grants on `restaurant_members` are revoked from browser users; invitation acceptance is the controlled insertion path. The original owner cannot be changed or removed.
- Owners can create a seven-day, single-use invitation link for a specific email and role, copy it, and send it manually by email or WhatsApp. The database stores only a SHA-256 token digest; acceptance requires a signed-in account with a confirmed email matching the invitation. Owners can revoke pending invitations. The platform does not send the invitation email automatically. The dashboard removes the token from the address bar immediately after capturing it, and the app sets a `no-referrer` policy so invitation URLs are not sent as referrer data to loaded resources.
- The original owner identity is immutable and a restaurant cannot have a second owner membership.
- New image uploads and replacements go only through the authenticated `process-restaurant-image` Edge Function: owners/managers may upload branding and menu images; editors may upload menu images only. Authenticated direct Storage INSERT/UPDATE is disabled. Direct object deletion remains scoped: owners/managers can delete branding/menu assets; editors can delete menu-item assets only.

## Pending work

- Add optional automatic invitation email delivery after selecting and configuring an email provider; current invitation links are shared manually.
- Test role isolation using separate owner, manager, editor and unrelated accounts against a live Supabase project.
