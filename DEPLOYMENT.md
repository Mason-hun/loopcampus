# LoopCampus deployment

## Current deployment

LoopCampus is deployed as two separate Vercel projects. The API and frontend are connected to the same GitHub repository, `Mason-hun/loopcampus`, and deploy from `main`.

| Component | Hosting | Project root | Public URL |
| --- | --- | --- | --- |
| Frontend | Vercel Hobby | `client/` | https://loopcampus.vercel.app |
| Backend API | Vercel Hobby | `api/` | https://loopcampusbackend.vercel.app |
| PostgreSQL | Neon | Existing `loopcampus-db` production branch / `neondb` database | Private connection |
| Email | Resend | API integration | Sender/account restrictions apply |
| Listing images | Cloudinary | API integration | Image URLs returned by Cloudinary |

The frontend and API are separate deployments. The client calls the public API origin directly in production; Vite's `/api` proxy is for local development only.

The frontend's `client/vercel.json` rewrites application paths to `/index.html`, so direct visits and reloads of client-side routes such as `/reset-password`, `/workspace`, and `/exchanges` can load the single-page application.

## Vercel frontend project

Project: `loopcampus`

- Repository: `Mason-hun/loopcampus`
- Production branch: `main`
- Root directory: `client`
- Framework: Vite
- Build command: `npm run build`
- Output directory: `dist`
- Environment variable: `VITE_API_BASE_URL=https://loopcampusbackend.vercel.app`

Do not put database credentials, JWT secrets, Resend credentials, or Cloudinary secrets in frontend variables. Values prefixed with `VITE_` are included in browser assets.

## Vercel backend project

Project: `loopcampusbackend`

- Repository: `Mason-hun/loopcampus`
- Production branch: `main`
- Root directory: `api`
- Runtime: Node.js 24.x
- Build script: `npm run build` (Prisma client generation followed by NestJS build)
- Start script in package: `npm run start:prod`

The API's root endpoint (`/`) is a basic health/smoke-check response. The public listings endpoint (`/listings`) was previously tested and returned records from the connected Neon database.

## Backend environment variables

Set these in the Vercel backend project's Production environment. Never commit their values.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon pooled PostgreSQL runtime connection |
| `DIRECT_URL` | Neon direct connection used by Prisma CLI/migrations |
| `JWT_SECRET` | Strong JWT signing secret (at least 32 bytes) |
| `CLIENT_ORIGIN` | `https://loopcampus.vercel.app` for browser CORS |
| `FRONTEND_URL` | `https://loopcampus.vercel.app` for verification and password-reset links |
| `RESEND_API_KEY` | Resend API credential |
| `RESEND_FROM_EMAIL` | Sender identity configured with Resend |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Cloudinary signing secret |

The deployed API uses ESM-compatible NestJS/Prisma output. The ESM compatibility change is recorded in Git history. If modifying Node runtime settings or `NODE_OPTIONS`, verify the deployed build and startup before removing any existing setting.

## Neon database and migrations

The deployed API uses the existing Neon project `loopcampus-db`, production branch, and `neondb` database. Runtime queries use the pooled `DATABASE_URL`; Prisma CLI migrations use the direct `DIRECT_URL`.

The checked-in migration history includes:

- `20261206120000_initial`
- `20261206130000_auth_email_verification`
- `20261206160000_listing_image_public_id`
- `20261207120000_request_transaction_lifecycle`
- `20261212201500_password_reset`
- `20261212203800_add_session_version`

The two password-recovery/session migrations were applied to the existing database and migration status was subsequently reported as up to date. Do not create a replacement database or reset the existing database as part of routine deployment.

Before applying future migrations:
1. Confirm `DATABASE_URL` and `DIRECT_URL` identify the intended database and branch.
2. Review the migration SQL.
3. Run `npm run db:migrate:status` from `api/`.
4. Apply checked-in migrations with `npm run db:migrate:deploy`.

Use `db:migrate:dev` only against a dedicated development database to author new migrations. Do not use `prisma db push` to bypass migration history.

## Resend email limitations

The API requires `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and `FRONTEND_URL` for email delivery.

The current testing sender is `onboarding@resend.dev`. Resend's test sender is restricted to the email address associated with the Resend account. Sending verification or password-recovery messages to arbitrary university recipients requires a verified sending domain and an authorized sender identity, subject to Resend's account limits and policies.

Email delivery was successfully tested for the account used during development. Do not promise that every facilitator or student can receive a verification email until the sender domain and recipient authorization have been configured and tested.

## Cloudinary image storage

The API uses Cloudinary for listing photographs. The backend requires the cloud name, API key, and API secret. The secret must remain server-side.

The implementation accepts JPEG, PNG, and WebP files up to 8 MiB each, with up to five images per listing. Uploads use a fixed application folder and the API verifies image content and returned metadata.

Existing listing images have loaded successfully in the deployed application. A separate live upload test should be completed and recorded before claiming that production uploads have been independently verified.

## Deployment verification

Previously completed manual checks:
- Frontend deployment reached Ready in Vercel.
- Backend deployment reached Ready in Vercel.
- API root returned HTTP 200.
- `/listings` returned HTTP 200 and listing data from Neon.
- Frontend loaded marketplace listings and associated Cloudinary images.
- Direct `/reset-password` navigation worked after adding the SPA rewrite.
- Password-recovery email delivery and reset flow were completed successfully for the configured account.

These are recorded manual checks, not a substitute for repeating them after a future deployment.

### Local end-to-end workflow verification

The development environment was also used for a thorough two-account exchange lifecycle test. The test covered submitting a request from one account, accepting it from the listing owner's account, recording confirmation from both participants, and reaching transaction completion. The resulting listing and transaction state remained visible in the frontend after the test, consistent with the application's use of the shared Neon database. This is evidence of locally exercised end-to-end behaviour and persisted state; it should not be presented as a separately repeated full exchange-lifecycle test against the production deployment.

### Release checklist

- [ ] Both Vercel projects show a Ready production deployment from the intended commit.
- [ ] Frontend homepage and direct client routes load, including after refresh.
- [ ] API root and `/listings` return expected responses.
- [ ] Authenticated registration/login and protected routes behave correctly.
- [ ] Verification and password-recovery email delivery work for an authorized recipient.
- [ ] A real listing image upload succeeds and the image loads from Cloudinary.
- [ ] A second account can submit a request, and the owner can accept or reject it.
- [ ] Both exchange participants can confirm completion, and the listing status updates correctly.
- [ ] No secrets or private tokens appear in screenshots, logs, or committed files.
