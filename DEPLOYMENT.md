# LoopCampus deployment guide

## Status

This document describes the intended deployment architecture; it does not record a completed deployment. No Vercel or Render configuration file or verified public application URL was found in the repository. The repository includes Neon-oriented PostgreSQL environment documentation, but this review did not connect to or inspect a live database. Deployment, email delivery and Cloudinary delivery therefore remain unverified.

## Intended architecture

- **Frontend:** Vercel static hosting for the Vite build output (`client/dist`).
- **API:** Render Node.js web service with the API working directory set to `api/`.
- **Database:** PostgreSQL on Neon. Use a pooled URL for API runtime and a direct URL for Prisma CLI migrations.
- **Email:** Resend, called by the API for verification messages.
- **Images:** Cloudinary, called by the API. `CLOUDINARY_API_SECRET` belongs only in the Render service environment.

These providers are the intended arrangement, not a verified deployment. The commands below are based on the existing package scripts. Confirm provider-specific settings and service health during deployment.

## Build and start commands

### Vercel frontend

Configure the Vercel project root as `client/`:

- Install: `npm install` (or the provider's lockfile-aware install command)
- Build: `npm run build`
- Output directory: `dist`
- Build-time environment: `VITE_API_BASE_URL` set to the public API origin, for example `https://<your-render-service>.onrender.com` (placeholder only)

Vite's build script runs `tsc -b && vite build`. The local `/api` proxy exists only in `client/vite.config.ts` for the development server; it does not proxy production traffic.

### Render API

Configure the service root directory as `api/`:

- Build command: `npm install && npm run build`
- Start command: `npm run start:prod`

The scripts resolve to `prisma generate && nest build` and `node dist/main`, respectively. The build runs Prisma Client generation, and Prisma's checked-in configuration reads `DIRECT_URL`; supply the required environment at build time where the configured Prisma CLI evaluates it. The running API needs `DATABASE_URL` and `JWT_SECRET` at minimum, plus service configuration for enabled features. Render supplies `PORT` to the process; the API reads `PORT` and otherwise defaults to `3000`.

## Environment variables

Set values through each provider's environment configuration. The names below match `api/.env.example` and `client/.env.example`; do not copy actual credentials into documentation or source control.

### Render API

| Variable | Required use |
| --- | --- |
| `DATABASE_URL` | Pooled Neon PostgreSQL connection for runtime queries |
| `DIRECT_URL` | Direct Neon connection for Prisma CLI generation/migrations |
| `JWT_SECRET` | Strong secret of at least 32 bytes |
| `PORT` | Render-provided listener port; the API defaults to 3000 if absent |
| `CLIENT_ORIGIN` | Exact deployed frontend origin, e.g. `https://<your-vercel-domain>`; multiple origins are comma-separated |
| `FRONTEND_URL` | Deployed frontend origin used in verification links |
| `RESEND_API_KEY` | Resend credential required for email delivery |
| `RESEND_FROM_EMAIL` | Sender identity configured for Resend |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Cloudinary secret; API service only |

### Vercel frontend

| Variable | Value |
| --- | --- |
| `VITE_API_BASE_URL` | Public Render API origin; no `/api` suffix is required by the current frontend API module |

Vite exposes `VITE_*` values in the browser bundle. Never put database credentials, JWT secrets, Resend credentials or Cloudinary API secrets in Vercel frontend variables.

## Database migration procedure

The Prisma schema and migration SQL are in `api/prisma/` and `api/prisma/migrations/`. Prisma CLI configuration in `api/prisma7.config.ts` uses `DIRECT_URL`; the application Prisma service uses `DATABASE_URL`.

Before release:

1. Configure and independently verify that `DIRECT_URL` points to the intended LoopCampus database and `DATABASE_URL` to its runtime pool.
2. From `api/`, inspect pending migrations with `npm run db:migrate:status`.
3. Review the checked-in migration SQL and take the database backup/operational precautions required by the database owner.
4. Apply migrations with `npm run db:migrate:deploy` against the intended environment.
5. Deploy/start the API after migration completion and verify service health through the deployment platform.

`npm run db:migrate:dev -- --name descriptive_change` is for authoring migrations against a dedicated development database. Do not use it against a shared/production database. Do not run reset commands against a deployed database. The migration status of any hosted database has not been verified in this documentation task.

## Frontend/API communication and CORS

The frontend sends requests to `VITE_API_BASE_URL`. Locally, the value `/api` is handled by Vite's dev proxy to `http://localhost:3000`, with `/api` stripped before forwarding. For separate production services, set the full public API origin in Vercel and set Render's `CLIENT_ORIGIN` to the exact Vercel origin. The NestJS bootstrap enables CORS for the comma-separated origins in `CLIENT_ORIGIN`, allows the API's configured HTTP methods and `Content-Type`/`Authorization` headers, and does not enable credentialed cookies. Authentication uses bearer JWTs.

## SPA routes

The client uses browser history paths including `/`, `/register`, `/login`, `/verify-email` and `/account`. Configure the static host to rewrite unknown paths to `/index.html` so direct visits, reloads and verification email links load the React application. Vercel typically needs a rewrite rule for this behavior; no such deployment rewrite configuration is currently checked in. Confirm the rule with direct-route and reload checks after setup.

## External services

### Resend

Configure `RESEND_API_KEY`, `RESEND_FROM_EMAIL` and `FRONTEND_URL` on the API service. Complete any required sender/domain verification in Resend and ensure the sender is permitted for the account. The repository configuration alone does not establish that emails are deliverable; actual receipt has not been verified.

### Cloudinary

Configure `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` on the API service only. The upload service uses the fixed `loopcampus/listings` folder and checks image inputs. The current uncommitted working-tree implementation adds an API-ingress limit of 8,388,608 bytes before the API forwards the image to Cloudinary; review and commit that change before treating the strict limit as part of a release. No Cloudinary production account configuration or upload has been verified here.

## Outstanding deployment steps

- Provision/confirm separate development and production Neon connection strings and validate their targets.
- Configure Vercel and Render services, environment variables, Vite API origin, CORS origin and SPA rewrite.
- Apply reviewed migrations with `db:migrate:deploy` only after verifying the target database.
- Configure an authorized Resend sender and validate real delivery.
- Configure Cloudinary credentials and validate a production upload, including size-limit behavior after the current working-tree change is reviewed and committed.
- Run the documented build, lint and test suites in the release environment and record their actual results.
- Record public deployment URLs only after deployment and direct verification.
