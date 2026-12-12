# LoopCampus

LoopCampus is a campus reuse marketplace for the Kisii University community. Students can list useful items for sale, donation, or exchange, discover available listings, and coordinate requests and handovers.

## Project goals and SDG alignment

LoopCampus supports **UN Sustainable Development Goal 12: Responsible Consumption and Production**, particularly target 12.5 (waste prevention and reduction through reuse) and target 12.8 (awareness of sustainable lifestyles). The application encourages reuse, but it does not currently calculate or claim measured environmental savings.

## Live application

- **Frontend:** https://loopcampus.vercel.app
- **Backend:** https://loopcampusbackend.vercel.app
- **Source repository:** https://github.com/Mason-hun/loopcampus

The frontend and API are deployed as separate Vercel projects. The API uses the existing Neon PostgreSQL database. The live frontend has been manually exercised for the main user journeys; deployment status and external-provider behaviour can change, so repeat the release checks in [DEPLOYMENT.md](DEPLOYMENT.md) before relying on the service.

## Implemented functionality

### Authentication and accounts

- Registration restricted to `kisiiuniversity.ac.ke` email addresses.
- Email verification, login, authenticated account lookup, and logout.
- Forgot-password and reset-password flows using single-use, time-limited tokens.
- Password reset increments a session version so previously issued access tokens are invalidated.
- Account page showing the signed-in user's account details and verification state.

Email verification confirms access to a university mailbox; it does not independently verify current student enrolment.

### Marketplace and listings

- Browse, search, and filter marketplace listings.
- View listing details, including condition, exchange method, price or desired exchange, and photographs.
- Create listings for sale, donation, or exchange.
- Upload JPEG, PNG, or WebP listing images through the authenticated API to Cloudinary (8 MiB maximum per image and up to five images per listing).
- Edit and withdraw eligible listings from the user's Workspace.
- Track listing states including available, reserved, completed, and withdrawn.

### Requests and exchanges

- Submit requests for available listings.
- View sent and received requests.
- Listing owners can accept or reject pending requests; requesters can cancel pending requests.
- Accepting a request reserves the listing, rejects competing pending requests, and creates an exchange transaction.
- Both participants can confirm handover. The transaction completes after both confirmations.
- Either participant can cancel an in-progress transaction; the listing is made available again.

### Workspace

- View personal listings and status totals.
- Filter listings by available, reserved, completed, and withdrawn status.
- Edit eligible listings and withdraw them.

## Technology stack and architecture

- **Frontend:** React 19, TypeScript, Vite 8.
- **Backend:** NestJS 12, TypeScript, Node.js, REST API.
- **Database:** PostgreSQL hosted on Neon.
- **ORM and migrations:** Prisma 7 with the PostgreSQL adapter.
- **Authentication:** JWT bearer tokens, bcrypt password hashing, university email verification.
- **Email:** Resend for verification and password-recovery messages.
- **Image storage:** Cloudinary; image files are stored externally, while image metadata is associated with listings in PostgreSQL.
- **Testing:** Jest and Supertest for the API; Vitest and Testing Library for the client.
- **Code quality:** Oxlint for the API and ESLint for the client.

The application is a modular monolith. HTTP controllers handle requests, DTOs validate input, services implement business rules, guards protect authenticated operations, and Prisma provides database access. The React client uses feature-oriented modules and communicates with the API over HTTP.

## Repository structure

```text
loopcampus/
├── api/
│   ├── prisma/
│   │   ├── migrations/
│   │   └── schema.prisma
│   ├── src/
│   │   ├── auth/
│   │   ├── listings/
│   │   ├── requests/
│   │   ├── transactions/
│   │   └── prisma/
│   └── test/
├── client/
│   ├── src/
│   │   ├── auth/
│   │   ├── listings/
│   │   ├── requests/
│   │   ├── exchanges/
│   │   └── workspace/
│   └── vercel.json
├── CONTRIBUTIONS.md
└── DEPLOYMENT.md
```

## Local development setup

### Requirements

- Node.js 22.12 or later (Vite 8 requirement; use a compatible current Node.js release).
- npm.
- A PostgreSQL database for local development.
- Resend and Cloudinary accounts if you want to test email and image integrations.

### 1. Configure the API

In PowerShell:

```powershell
cd api
npm.cmd install
Copy-Item .env.example .env
```

Set the variables in `api/.env`:

- `DATABASE_URL`: PostgreSQL runtime connection string. A Neon pooled connection is suitable.
- `DIRECT_URL`: direct PostgreSQL connection used by Prisma CLI migrations.
- `JWT_SECRET`: a random secret of at least 32 bytes.
- `CLIENT_ORIGIN`: allowed frontend origin, normally `http://localhost:5173` locally.
- `FRONTEND_URL`: frontend base URL used to construct verification and password-reset links.
- `RESEND_API_KEY` and `RESEND_FROM_EMAIL`: email provider settings.
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`: image storage settings.

Generate the Prisma client, validate the schema, and apply reviewed migrations to your **development database**:

```powershell
npm.cmd run prisma:generate
npm.cmd run prisma:validate
npm.cmd run db:migrate:deploy
npm.cmd run start:dev
```

The API defaults to port 3000.

### 2. Configure the client

In a second terminal:

```powershell
cd client
npm.cmd install
Copy-Item .env.example .env
npm.cmd run dev
```

For local development, `VITE_API_BASE_URL=/api`; Vite proxies these requests to the local API. The client defaults to `http://localhost:5173`.

### Database safety

Use a dedicated development database when creating migrations. Review migration SQL before applying it. Use `db:migrate:dev` only against a development database to author a migration; use `db:migrate:deploy` to apply checked-in migrations to a verified target. Do not use `prisma db push` as a substitute for the checked-in migration history.

## Environment variables

Configure secrets through local environment files or the deployment provider. Never commit real credentials.

| Variable | Component | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | API | PostgreSQL runtime connection (Neon pooled URL) |
| `DIRECT_URL` | API / Prisma CLI | Direct PostgreSQL connection for migrations |
| `PORT` | API | HTTP listen port; defaults to 3000 |
| `CLIENT_ORIGIN` | API | Comma-separated allowed browser origins for CORS |
| `JWT_SECRET` | API | JWT signing secret; at least 32 bytes |
| `FRONTEND_URL` | API | Base URL for verification and password-reset links |
| `RESEND_API_KEY` | API | Resend API credential |
| `RESEND_FROM_EMAIL` | API | Sender identity configured with Resend |
| `CLOUDINARY_CLOUD_NAME` | API | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | API | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | API only | Cloudinary signing secret |
| `VITE_API_BASE_URL` | Client | API origin in production; `/api` for local development |

Do not place backend secrets in `VITE_*` variables: Vite embeds those values in browser-delivered assets.

## Client routes

The client uses a small browser-history router rather than a routing library.

- `/` — landing page
- `/marketplace` — marketplace discovery
- `/listings/new` — create a listing (authenticated)
- `/listings/:id` — listing details
- `/requests` — sent and received requests (authenticated)
- `/exchanges` — exchange tracking and participant confirmation (authenticated)
- `/workspace` — personal listings and listing management (authenticated)
- `/register`, `/login`, `/account` — account journeys
- `/verify-email` — email verification
- `/forgot-password`, `/reset-password` — password recovery

## Useful scripts

Run commands from the relevant `api/` or `client/` directory.

| Purpose | API | Client |
| --- | --- | --- |
| Development | `npm run start:dev` | `npm run dev` |
| Build | `npm run build` | `npm run build` |
| Lint | `npm run lint` | `npm run lint` |
| Tests | `npm test -- --runInBand` | `npm test` |
| E2E tests | `npm run test:e2e -- --runInBand` | — |
| Prisma validation | `npm run prisma:validate` | — |
| Migration status | `npm run db:migrate:status` | — |
| Apply checked-in migrations | `npm run db:migrate:deploy` | — |

## Testing evidence

The project includes API unit and end-to-end tests, plus client component and workflow tests. Previously recorded verification results were 62 API unit tests, 20 API end-to-end tests, and 86 client tests. These are historical results from the development verification process, not a claim that the tests were rerun for every deployment. Run the scripts above to reproduce the checks in your environment.

## Deployment

The deployed application uses two Vercel projects, Neon PostgreSQL, Resend, and Cloudinary. See [DEPLOYMENT.md](DEPLOYMENT.md) for the deployed URLs, project settings, environment configuration, integration limitations, and release checklist.
