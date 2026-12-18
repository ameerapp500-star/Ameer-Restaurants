# Cloudflare Pages preview deployment check

This documentation-only commit is intentionally placed on `storefront-olive-refresh` to produce a fresh Git push event after the Cloudflare Pages Git integration and preview-branch settings were confirmed.

## Safety boundaries

- Production remains on `main`.
- This commit does not change application code, database migrations, Edge Functions, secrets, environment variables, domains, or production configuration.
- Do not merge pull request #1 or promote this branch to production as part of this check.

## Expected result

Cloudflare Pages should detect the new commit on the non-production branch and create a Preview deployment. If no deployment appears, inspect the Cloudflare Pages deployment details and Git integration webhook/build logs before making further changes.
