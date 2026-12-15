# Vercel deployment

The production website is connected to the GitHub repository `ameerapp500-star/Ameer-Restaurants`.

- Production branch: `main`.
- Framework: Vite.
- Build command: `npm run build`.
- Output directory: `dist`.
- Hosting target: Vercel Hobby (free), using the provided `vercel.app` domain.
- A push to `main` should trigger a Vercel production deployment through the connected Git integration.

Do not add paid plans, paid domains, payment details, or secret credentials to the repository.

A successful source commit is not proof of a successful deployment. Confirm the Vercel build result and test the deployed routes before treating the website as live. The platform-admin route and backend-dependent features still require their configured HTTPS origin and a separately selected Supabase project before the owner APK or production operations can be validated.
