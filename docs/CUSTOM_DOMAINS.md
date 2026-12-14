# Custom domains for restaurant storefronts

## Current repository implementation
- One custom hostname can be registered per restaurant.
- Registration is available only to the authenticated restaurant owner.
- The current subscription must be `trialing` or `active` and its plan must have `custom_domain_enabled = true`.
- Hostnames are normalized to lowercase and validated as DNS hostnames; URLs, paths, ports, wildcards and malformed names are rejected.
- A hostname can belong to only one restaurant.
- Registration creates a random 48-character verification token and stores it in the tenant domain registry.
- The owner adds a DNS TXT record and asks the `restaurant-domains` Edge Function to verify it using a public DNS-over-HTTPS lookup.
- Only the service-role-only database function can change a domain to `verified`; the browser cannot mark a domain verified.
- RLS allows only the restaurant owner to read the domain record and verification token.

## Owner verification steps
1. Open the restaurant dashboard and select **الدومين الخاص**.
2. Enter the hostname only, for example `menu.example.com` (no `https://`, path or port).
3. Add the displayed TXT record at the domain's DNS provider:
   - Type: `TXT`
   - Name/Host: `_ameer-verify.menu.example.com` (use the exact name shown in the dashboard)
   - Value: the generated verification token.
4. Wait for DNS propagation, then press **تحقق من سجل DNS**.
5. A successful check proves control of the hostname and changes the registry status to `verified`.

## Important activation boundary
`verified` means ownership was proven; it does NOT mean the restaurant website is already served on that hostname. The repository does not yet select or configure a frontend hosting provider, create its custom-hostname route, point the customer's CNAME/A record to a platform target, or issue/attach a TLS certificate. Until those hosting steps are implemented and tested, the existing `/r/:slug` storefront URL remains the working address.

Do not use Supabase project Custom Domains as a substitute for frontend website hosting. Supabase's custom-domain feature changes the API hostname for a Supabase project; it is not intended to host the frontend website. See the official [Supabase Custom Domains guide](https://supabase.com/docs/guides/platform/custom-domains).

## Backend setup still required
- Apply migrations in timestamp order, including `20261215130000_restaurant_custom_domains.sql` and `20261215140000_owner_domain_entitlement.sql`.
- Deploy `supabase/functions/restaurant-domains` and set `RESTAURANT_DOMAINS_ALLOWED_ORIGIN` to the exact dashboard origin.
- Choose a frontend hosting/provider architecture that supports multi-tenant custom hostnames and managed TLS.
- Implement verified-hostname routing to the correct restaurant, including tenant-safe unknown-host handling and cache invalidation.
- Only then add a separate `active` lifecycle state and test activation, removal, expiry, reassignment, and certificate renewal end-to-end.
