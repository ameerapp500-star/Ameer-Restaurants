# Vercel development preview

The existing Vercel project has been used for development previews. Its current Hobby/free plan is not an approved production host for this commercial restaurant SaaS: Vercel documents Hobby as personal/non-commercial use only.

- GitHub repository: `ameerapp500-star/Ameer-Restaurants`.
- Development branch: `storefront-olive-refresh`.
- Production branch: `main` (do not merge or deploy without explicit owner approval).
- Framework: Vite.
- Build command: `npm run build`.
- Output directory: `dist`.
- SPA fallback: `vercel.json`.

Do not add paid plans, paid domains, payment details, or secret credentials to the repository. Do not assume that a green source CI run means Vercel deployed a new preview. Confirm the deployment's exact commit and Ready status, then test direct routes.

For the no-cost hosting fallback and safe preview setup, see `docs/CLOUDFLARE_PAGES_DEPLOYMENT.md`. Cloudflare Pages is prepared in source but is not connected or deployed by this document. Production hosting selection, custom-domain attachment, and DNS changes require explicit owner approval.
