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
- Membership listing, role changes and removal are exposed through an owner-only dashboard screen and owner-scoped RPC/RLS policies. The original owner cannot be changed or removed.
- New staff invitations by email are not implemented yet; the current screen manages accounts that already have restaurant membership.
- The original owner identity is immutable and a restaurant cannot have a second owner membership.

## Pending work

- Add secure owner-triggered invitations by email, with expiring invitation records and acceptance checks.
- Add secure owner-triggered invitations by email, with expiring invitation records and acceptance checks.
- Test role isolation using separate owner, manager, editor and unrelated accounts against a live Supabase project.
