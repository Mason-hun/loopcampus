# Contributions and milestones

## Project ownership

LoopCampus was developed as an individual capstone project. The visible Git history attributes the inspected project commits to the repository owner, `Mason-hun`. Git author metadata records the configured commit identity; it is not independent verification of a person's identity or of work performed outside the repository.

This document summarizes committed implementation milestones. It does not imply that every feature was completed in a single commit or that a commit alone proves production behaviour.

## Major implementation milestones

| Milestone | Work represented in the repository |
| --- | --- |
| Project foundation | Initialized the React/Vite client and NestJS API; established the PostgreSQL/Prisma data layer and migration workflow. |
| Authentication | Implemented university-email registration, email verification, login, JWT authentication, account lookup, and client account journeys. |
| Listing management | Added listing data models, API endpoints, validation, marketplace discovery, listing details, creation, and owner-authorized editing/withdrawal. |
| Image integration | Added authenticated Cloudinary uploads, image validation, listing-image association, and client upload/preview workflows. |
| Requests | Implemented request submission, duplicate-pending-request protection, owner accept/reject actions, and requester cancellation. |
| Exchange lifecycle | Added transaction creation on acceptance, listing reservation, participant confirmation, completion, and cancellation handling. |
| Workspace | Added personal listing totals, status filters, listing management, and the client Workspace experience. |
| Account recovery | Added password-reset requests, time-limited single-use reset tokens, reset email delivery, and session-version invalidation. |
| Deployment | Deployed the frontend and backend as separate Vercel projects, connected the existing Neon PostgreSQL database, and configured the client SPA rewrite. |
| Quality and verification | Added API unit and end-to-end tests, client tests, lint/build checks, and manual production smoke tests. |

## Selected Git milestones

The following commits mark important stages in the visible history:

| Commit | Milestone |
| --- | --- |
| `66b4d97` | Initialized the React/Vite client and NestJS API. |
| `7f89a6b` | Added the Prisma/PostgreSQL foundation. |
| `b2ea757` | Implemented authentication APIs and client account flows. |
| `c15b8f3` | Added listing management API and tests. |
| `cb685d3` | Added Cloudinary listing-image upload. |
| `80e69d0` | Implemented request and transaction lifecycle APIs. |
| `758d515` | Added client listing creation, detail, image, and request submission. |
| `bb8c79b` | Added client request management. |
| `a9d438f` | Resolved API ESM compatibility for deployment. |
| `9acce37` | Added secure password recovery and session invalidation. |
| `f237476` | Added Vercel SPA route fallback for direct client navigation. |

## Verification notes

Previously recorded automated verification results were:
- API unit tests: 62
- API end-to-end tests: 20
- Client tests: 86
- API/client builds and lint checks passed during the recorded verification run.

These are historical verification results and should be rerun when validating a later code revision.

Manual production checks previously confirmed that the frontend and backend deployed successfully, the API returned listing data from Neon, marketplace images loaded, direct password-reset navigation worked, and the configured password-recovery email/reset flow completed successfully.

A thorough two-account exchange lifecycle was manually tested in the local development environment: request submission, owner acceptance, confirmation by both participants, and transaction completion. The resulting state remained visible in the frontend afterward, consistent with persistence in the shared Neon database. This supports a claim of local end-to-end verification, but not a claim that the complete exchange lifecycle was independently repeated against the production deployment. A separate live Cloudinary upload should still be verified before describing production uploads as independently tested.

## Current limitations and future improvements

The current implementation is suitable for the academic demonstration, but further engineering work could include:
- Shared rate-limit storage for serverless instances.
- A hardened browser-session strategy and token refresh workflow.
- Automated CI for pull requests and pushes.
- A complete image deletion and orphan-cleanup lifecycle.
- Application-level error boundaries and broader operational monitoring.
- Verified email sender-domain configuration for delivery to other university recipients.

These are future hardening opportunities, not claims that the current core application is non-functional.
