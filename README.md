# LoopCampus

LoopCampus is a campus reuse marketplace for the Kisii University community. It supports listings for sale, donation, or exchange and helps students coordinate item requests.

## Sustainable Development Goal alignment

LoopCampus supports **UN Sustainable Development Goal 12: Responsible Consumption and Production**, particularly target 12.5 (waste prevention and reduction through reuse) and target 12.8 (awareness of sustainable lifestyles). The application does not currently calculate or claim measured environmental savings.

## Status

The current branch contains working client journeys for authentication, marketplace discovery, listing creation and detail, image upload, request submission, and request management. Backend APIs additionally implement listing editing and the exchange transaction lifecycle; those workflows are not yet exposed end-to-end in the client.

### Implemented

**Backend**
- Registration restricted to `kisiiuniversity.ac.ke`, email verification, login, and JWT-protected identity lookup.
- Listing creation, browsing/search/filtering, detail retrieval, owner-authorized editing and withdrawal.
- Authenticated Cloudinary uploads for JPEG, PNG, and WebP listing images, limited to 8 MiB per image.
- Request submission and management. Owners can accept or reject requests; requesters can cancel pending requests.
- Exchange lifecycle: accepting a request reserves the listing and creates a transaction; either participant can confirm completion, which completes the transaction once both confirm. Participants can cancel an in-progress transaction, restoring listing availability.

**Client workflows**
- Register, verify email, log in, restore the signed-in session, view account details, and log out.
- Browse, search and filter the marketplace; view listing details; create listings with photos; submit requests.
- Review sent and received requests, and cancel, accept, or reject eligible requests.

There is no client listing-edit screen or transaction confirmation/management screen yet. Email verification confirms access to a university mailbox, not current student enrolment.

## Stack and architecture

- **Client:** React 19, TypeScript, Vite 8; a single-page app with browser-history navigation.
- **API:** NestJS 12, TypeScript, Node.js; REST controllers, DTO validation, services, JWT guards and request throttling.
- **Data:** PostgreSQL and Prisma 7; runtime queries use `DATABASE_URL`, while Prisma CLI migrations use `DIRECT_URL`.
- **Integrations:** Resend for verification email; Cloudinary for listing images. Image files are stored in Cloudinary, not PostgreSQL.
- **Tests and quality:** Jest/Supertest for the API, Vitest/Testing Library for the client, Oxlint for the API, ESLint for the client.

Resend email verification has been tested successfully with a real inbox. Production email delivery and sender-domain readiness have not been verified; production deployment and production Cloudinary integration have not been verified.

The React client communicates with the NestJS REST API. Controllers handle HTTP requests, DTOs validate incoming data, and services contain business logic. Guards enforce authentication and protect restricted operations; services check ownership and participant authorization. Prisma provides database access and persistence. In local development, Vite proxies `/api` to `http://localhost:3000` and strips the prefix. For separate production services, the client must call the public API origin and the API must allow the deployed client origin through CORS.

## Local setup

Use Node.js supported by Vite 8 (Node 22.12+ is recommended) and npm. Install dependencies separately:

```powershell
cd api
npm.cmd install
Copy-Item .env.example .env
```

Set `DATABASE_URL` to the PostgreSQL runtime connection, `DIRECT_URL` to the direct connection used by Prisma CLI, and `JWT_SECRET` to a random secret of at least 32 bytes. Set the email and Cloudinary values to use those integrations. Keep `.env` private and untracked.

```powershell
npm.cmd run prisma:generate
npm.cmd run prisma:validate
npm.cmd run db:migrate:deploy
npm.cmd run start:dev
```

Only apply the checked-in migrations to a database you intend to initialize. Use a dedicated development database for migration authoring with `npm.cmd run db:migrate:dev -- --name descriptive_change`; Prisma CLI reads `DIRECT_URL`.

In another terminal:

```powershell
cd client
npm.cmd install
Copy-Item .env.example .env
npm.cmd run dev
```

The Vite development server defaults to `http://localhost:5173`; the API defaults to port `3000`.

## Environment variables

Names match `api/.env.example` and `client/.env.example`. Supply real values through local environment files or a deployment secret manager; never commit secrets.

| Variable | Used by | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | API | PostgreSQL runtime connection (Neon pooler in the intended setup) |
| `DIRECT_URL` | API / Prisma CLI | Direct PostgreSQL connection for Prisma CLI and migrations |
| `PORT` | API | Listen port; defaults to `3000` |
| `CLIENT_ORIGIN` | API | Comma-separated allowed browser origins; defaults to local Vite origin |
| `JWT_SECRET` | API | JWT signing secret; at least 32 bytes |
| `RESEND_API_KEY` | API | Resend API credential |
| `RESEND_FROM_EMAIL` | API | Sender identity configured in Resend |
| `FRONTEND_URL` | API | Base URL used to construct `/verify-email` links |
| `CLOUDINARY_CLOUD_NAME` | API | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | API | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | API only | Cloudinary signing secret; never expose to the client |
| `VITE_API_BASE_URL` | Client | API base; `/api` locally, public API origin when deployed separately |

## Routes and available scripts

Client paths: `/`, `/marketplace`, `/listings/new`, `/listings/:id`, `/requests`, `/register`, `/login`, `/verify-email`, and `/account`. The client uses a small custom `history`/`popstate` router rather than a routing library.

Run scripts from `api/` or `client/`:

| Purpose | API | Client |
| --- | --- | --- |
| Development | `npm run start:dev` | `npm run dev` |
| Build | `npm run build` | `npm run build` |
| Lint | `npm run lint` | `npm run lint` |
| Tests | `npm test -- --runInBand` | `npm test` |
| E2E tests | `npm run test:e2e -- --runInBand` | — |
| Prisma | `npm run prisma:generate`, `npm run prisma:validate` | — |
| Migration status / deploy | `npm run db:migrate:status`, `npm run db:migrate:deploy` | — |
| Production start / preview | `npm run start:prod` | `npm run preview` |

## Screenshots

- `[Screenshot placeholder: current landing page]`
- `[Screenshot placeholder: marketplace and listing detail]`
- `[Screenshot placeholder: listing creation and request management]`

## Planned work and deployment

Planned work includes a broader Workspace experience, Admin workflows, client listing editing and transaction confirmation, and production deployment. No production deployment has been verified. See [DEPLOYMENT.md](DEPLOYMENT.md) for the intended hosting setup and its verification checklist.
