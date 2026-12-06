# LoopCampus

LoopCampus is a university-focused circular economy marketplace for the Kisii University community. It is intended to help students pass useful belongings to other students through resale, donation and exchange. Informal channels can make it hard to find items and coordinate with confidence; LoopCampus is being built to make that reuse journey easier to discover and manage.

## Sustainable Development Goal alignment

LoopCampus aligns with **UN Sustainable Development Goal 12: Responsible Consumption and Production**, especially target 12.5 (reducing waste through prevention, reduction, recycling and reuse) and target 12.8 (promoting awareness of sustainable lifestyles). The product supports reuse; it does not currently calculate or claim measured environmental savings.

## Project status and features

This repository is an MVP in progress. The backend foundation and authentication journey are implemented, but the complete marketplace experience is not yet available.

### Implemented in the current branch

- Student account registration for the `kisiiuniversity.ac.ke` email domain, email verification, login, JWT-protected identity lookup and logout in the client.
- PostgreSQL data model and Prisma migrations for users, listings, listing images, requests and transactions.
- Listing API for creating, browsing, filtering, searching, viewing, editing and withdrawing available listings. Listing exchange terms are validated by the API and database constraints.
- Cloudinary image upload API with authenticated ownership checks. The current working tree includes an uncommitted change that accepts multipart files at the API, enforces an 8 MiB ingress limit, checks image signatures and forwards accepted images to Cloudinary. The client upload utility/picker changes for this flow are also uncommitted. The committed Cloudinary milestone supports listing image association; the stricter server-side upload path still requires review and commit.
- A minimal responsive landing and authentication interface, account view, and a reusable listing image picker component.

Email verification confirms access to a university mailbox; it does not prove current student enrolment.

### Not implemented yet

- Marketplace browsing and listing-management screens in the React application. Backend listing endpoints exist, but the frontend does not yet provide complete marketplace journeys.
- Request creation and management endpoints, transaction handover/completion workflows, and the full user dashboard. Request and Transaction are currently represented in the database model only.
- Production deployment and publicly verified application URLs.
- Measured reuse or environmental impact reporting.

## Technology and architecture

| Area | Technology |
| --- | --- |
| Frontend | React, TypeScript, Vite |
| Backend | NestJS, TypeScript, Node.js |
| Persistence | PostgreSQL, Prisma 7, `@prisma/adapter-pg` |
| Authentication | bcryptjs password hashing, JWT bearer authentication, Resend verification email |
| Listing images | Cloudinary; image binaries are stored outside PostgreSQL |
| Quality tools | Jest, Supertest, Vitest, ESLint, Oxlint |

The client is a Vite single-page application. It calls the NestJS REST API. In local development Vite proxies `/api` to `http://localhost:3000` and removes the `/api` prefix. NestJS uses `DATABASE_URL` for pooled runtime connections; Prisma CLI configuration uses `DIRECT_URL` for migrations. Controllers handle HTTP, services hold domain behavior, DTOs validate input, guards protect authenticated operations and Prisma provides persistence.

## Local development

Use Node.js 24 and npm. Install dependencies separately for the API and client.

### 1. Configure the API

```powershell
cd api
npm install
Copy-Item .env.example .env
```

Set the placeholders in `api/.env` for a LoopCampus PostgreSQL database and the services you intend to use. Keep the file private and untracked. `DATABASE_URL` is the pooled runtime URL; `DIRECT_URL` is the direct database URL used by Prisma CLI. The API also needs `JWT_SECRET` (at least 32 bytes). Resend and Cloudinary values are needed for those integrations.

Generate Prisma Client and check the schema:

```powershell
npm run prisma:generate
npm run prisma:validate
```

For a fresh, dedicated development database, apply the checked-in migrations with `npm run db:migrate:deploy`. To author a new migration, use `npm run db:migrate:dev -- --name descriptive_change` only against a dedicated development database, never a shared/production database. Prisma CLI uses `DIRECT_URL`. Check migration state with `npm run db:migrate:status`.

Start the API:

```powershell
npm run start:dev
```

The API defaults to port `3000`.

### 2. Configure and start the client

In another terminal:

```powershell
cd client
npm install
Copy-Item .env.example .env
npm run dev
```

The local Vite proxy routes `/api/auth/...` to the API. The `client/.env.example` value `VITE_API_BASE_URL=/api` is appropriate for local development. The default frontend development port is `5173`.

### Environment variables

Examples contain placeholders only; configure real values in local environment files or your deployment provider's secret manager.

| Variable | Used by | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | API | Pooled PostgreSQL runtime connection |
| `DIRECT_URL` | API/Prisma CLI | Direct PostgreSQL connection for Prisma CLI and migrations |
| `PORT` | API | HTTP listen port; defaults to `3000` |
| `CLIENT_ORIGIN` | API | Comma-separated allowed browser origins for CORS |
| `JWT_SECRET` | API | Strong JWT signing/verification secret, minimum 32 bytes |
| `RESEND_API_KEY` | API | Resend email delivery credential |
| `RESEND_FROM_EMAIL` | API | Configured sender identity for verification email |
| `FRONTEND_URL` | API | Base frontend URL used to construct verification links |
| `CLOUDINARY_CLOUD_NAME` | API | Cloudinary account cloud name |
| `CLOUDINARY_API_KEY` | API | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | API only | Cloudinary signing/upload secret; never expose to the browser |
| `VITE_API_BASE_URL` | Client | API base URL; `/api` locally or the public API origin when deployed separately |

Variable names are taken from `api/.env.example` and `client/.env.example`. Do not commit `.env` files.

## Commands

Run commands from the corresponding `api/` or `client/` directory.

| Purpose | API | Client |
| --- | --- | --- |
| Development server | `npm run start:dev` | `npm run dev` |
| Production build | `npm run build` | `npm run build` |
| Lint | `npm run lint` | `npm run lint` |
| Unit tests | `npm test -- --runInBand` | `npm test` |
| E2E tests | `npm run test:e2e -- --runInBand` | — |
| Prisma validation | `npm run prisma:validate` | — |
| Prisma client generation | `npm run prisma:generate` | — |
| Migration status | `npm run db:migrate:status` | — |

These commands are the package scripts/configured test commands; this documentation update does not claim that the suites were run.

## Screenshots

Screenshots were not available in the repository when this document was prepared.

- `[Screenshot placeholder: LoopCampus landing page]`
- `[Screenshot placeholder: registration and email verification]`
- `[Screenshot placeholder: marketplace listing experience when implemented]`

## Deployment

No deployed frontend or backend URL has been verified. See [DEPLOYMENT.md](DEPLOYMENT.md) for the intended Vercel, Render and Neon setup and remaining deployment steps.
