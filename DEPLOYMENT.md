# LoopCampus deployment

## Status: intended, not verified

The intended arrangement is a Vercel-hosted Vite client, a Render-hosted NestJS API, Neon PostgreSQL, Resend email, and Cloudinary images. No Vercel or Render deployment configuration or verified public application URL is present in the repository. The Neon development connection and migration status have been verified, with all four checked-in migrations applied. This does not verify a production database, which has not been configured. Production deployment, sender-domain authorization and delivery to arbitrary recipients, and production Cloudinary integration remain unverified.

## Vercel client

Configure a Vercel project with `client/` as its root directory:

- Install command: `npm install`
- Build command: `npm run build` (`tsc -b && vite build`)
- Output directory: `dist`
- Set `VITE_API_BASE_URL` to the public API origin, without an `/api` suffix.
- Add an SPA rewrite from application paths to `/index.html`. No Vercel rewrite configuration is checked in; verify direct visits and reloads after configuring it.

The custom client router handles `/`, `/marketplace`, `/listings/new`, `/listings/:id`, `/requests`, `/register`, `/login`, `/verify-email`, and `/account`. Vite's `/api` proxy is development-only and does not proxy production requests.

## Render API

Create a Node web service rooted at `api/`:

- Build command: `npm install && npm run build`
- Start command: `npm run start:prod`
- Optional health-check path: `/` (the API has a root GET endpoint).

The build script runs `prisma generate && nest build`; `api/prisma7.config.ts` reads `DIRECT_URL`, so make that variable available during the build as well as for migrations. The running service needs `DATABASE_URL` and `JWT_SECRET`; configure the remaining values below for enabled integrations. The API listens on Render's `PORT` or defaults to `3000`.

Set `CLIENT_ORIGIN` to the exact deployed client origin (comma-separated if more are needed). The API enables CORS for these origins, without credentialed cookies; authentication uses bearer JWTs.

## Neon and Prisma

The environment example and Prisma configuration distinguish pooled API traffic from direct Prisma CLI access:

- `DATABASE_URL`: Neon pooled PostgreSQL connection used by the API at runtime.
- `DIRECT_URL`: Neon direct connection used by Prisma CLI, including migrations.

The schema and four checked-in migrations are under `api/prisma/`. The Neon development connection and migration status have been verified; all four checked-in migrations are applied there. The production deployment database has not been configured or verified. Before a production deployment, verify that both URLs point to the intended production database/branch, review migration SQL and run `npm run db:migrate:status` from `api/`. Apply reviewed migrations with `npm run db:migrate:deploy` against the verified target. Use `db:migrate:dev` only with a dedicated development database to author migrations.

## Environment variables

Configure these values in provider secret/environment settings, not in source control:

| Variable | API use |
| --- | --- |
| `DATABASE_URL` | Pooled PostgreSQL runtime connection |
| `DIRECT_URL` | Direct PostgreSQL connection for Prisma CLI/build/migrations |
| `JWT_SECRET` | Random secret of at least 32 bytes |
| `PORT` | Render-provided listener port |
| `CLIENT_ORIGIN` | Exact client origin(s) allowed by CORS |
| `FRONTEND_URL` | Client base URL used in verification links |
| `RESEND_API_KEY` | Resend API credential |
| `RESEND_FROM_EMAIL` | Sender identity accepted by the Resend account |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret; API only |

Set `VITE_API_BASE_URL` on Vercel to the public Render API origin. Vite embeds `VITE_*` values in client code: do not put database, JWT, Resend, or Cloudinary secrets there.

## Resend sender requirements

The API sends from the configured `RESEND_FROM_EMAIL`; the example value is only a placeholder. Resend's `onboarding@resend.dev` test sender is limited to sending to the email address associated with the Resend account. To send verification messages to other recipients, verify a domain in Resend and use a sender identity on that verified domain, subject to the account's current sending limits and policies. LoopCampus email verification was successfully tested with a real institutional inbox in development. Production sender-domain authorization and delivery to arbitrary university recipients remain unverified.

## Cloudinary

The API requires `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`. Keep the secret on the API service only. The implementation accepts one JPEG, PNG, or WebP image up to 8 MiB per upload, checks image content, and uploads to the fixed `loopcampus/listings` folder. This reflects repository code; it does not verify any production Cloudinary account or upload.

## Release checks

1. Configure and verify provider settings, service secrets, allowed origins, SPA rewrites, and database targets.
2. Review migration SQL and confirm the intended database before running `db:migrate:deploy`.
3. Build and deploy both services; check the API root endpoint and direct client routes.
4. Verify real verification-email delivery with an authorized sender and test a Cloudinary upload.
5. Run the documented API/client tests and record results. Do not describe the deployment or integrations as production-verified until those checks have succeeded.
