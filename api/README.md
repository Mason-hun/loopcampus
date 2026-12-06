# LoopCampus API

NestJS API for the LoopCampus student reuse marketplace.

## Database architecture

The API uses PostgreSQL through Prisma ORM 7. The Prisma schema and migrations are in `prisma/`. `PrismaService` is the centralized, injectable database client; the global `PrismaModule` owns its lifecycle. Prisma Client is generated into `src/generated/prisma/` and is ignored by Git.

The first schema defines users, listings, listing images, requests, and transactions. Listing categories and lifecycle values are enums. A transaction points to one unique request; the request and its listing identify the requester and owner. PostgreSQL migration constraints additionally enforce valid exchange-method pricing and a single accepted request per listing. Rules that depend on a workflow (for example, forbidding a user from requesting their own listing and accepting only an eligible request) belong in the future service layer.

## Environment

Copy `.env.example` to `.env` and fill in values from the LoopCampus Neon project. Do not commit `.env` or share its contents.

- `DATABASE_URL`: pooled Neon PostgreSQL connection for API runtime traffic.
- `DIRECT_URL`: direct Neon PostgreSQL connection for Prisma CLI and migrations.
- `PORT`: optional HTTP port; defaults to `3000`.
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`: sign authenticated direct image uploads. The secret stays on the API server.

Authenticated multipart endpoints `POST /listings/images/upload` and `POST /listings/:id/images/upload` accept one JPEG, PNG, or WebP file up to 8,388,608 bytes. NestJS/Multer enforces the limit before the request is forwarded to Cloudinary; the API also checks the file's magic bytes and MIME consistency. The Cloudinary API secret remains server-side. The API generates a user-scoped public ID in the fixed `loopcampus/listings` folder, uploads the file to Cloudinary, validates Cloudinary's signed response, and returns only verified association metadata. Existing-listing uploads are restricted to the owner of an available listing. Listing image associations store the secure delivery URL and unique public ID, not binary data. `POST /listings` attaches returned image metadata; `PATCH /listings/:id` appends new distinct image associations when `images` is supplied, and leaves existing images intact when omitted or when the supplied images are already associated. Apply the additive `ListingImage.publicId` migration through the normal reviewed deployment migration process before deploying this code.

Prisma 7 loads the environment explicitly through `prisma7.config.ts` for CLI commands. Nest loads the local `.env` from `main.ts`; production can provide the same variables through its environment manager.

## Local development

From `api/`:

```bash
npm install
npm run prisma:generate
npm run start:dev
```

The build script generates Prisma Client before compiling NestJS:

```bash
npm run build
npm run start:prod
```

## Migrations

Create a migration from a schema change only with `DIRECT_URL` pointed at a dedicated development database (and a separate shadow database if the host requires it):

```bash
npm run db:migrate:dev -- --name descriptive_change
```

Inspect migration state, then apply committed migrations to a configured deployment database:

```bash
npm run db:migrate:status
npm run db:migrate:deploy
```

`db:migrate:dev` is for development databases and may use a shadow database. The supplied local `DIRECT_URL` currently targets the Neon production branch, so do not run `db:migrate:dev` with that value. Use a separate development branch/database for authoring future migrations. `db:migrate:deploy` applies reviewed pending migration SQL; verify the target environment before running it. Do not use database reset commands against shared or production databases.

Other checks:

```bash
npm run prisma:validate
npm run prisma:generate
npm run lint
npm test -- --runInBand
npm run test:e2e -- --runInBand
```
