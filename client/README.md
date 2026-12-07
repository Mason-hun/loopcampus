# LoopCampus client

React, TypeScript and Vite frontend for the LoopCampus Kisii University pilot.

## Local setup

1. Install Node.js 24 and run `npm install` in `client/`.
2. Copy `.env.example` to `.env` if you need to override the API URL. Vite ignores `.env` files through the repository `.gitignore`.
3. Start the NestJS API on port 3000, then run `npm run dev` in `client/`. The `/api` development proxy forwards requests to the API and removes the `/api` prefix.
4. The frontend expects the API contract at `POST /auth/register`, `POST /auth/verify-email`, `POST /auth/resend-verification`, `POST /auth/login`, and authenticated `GET /auth/me`.

For a separately deployed frontend, set `VITE_API_BASE_URL` to the public API origin (for example `https://api.example.edu`). Configure the API's `CLIENT_ORIGIN` with the exact deployed frontend origin. The NestJS API enables CORS without cookies; authentication uses the Bearer token response.

Configure the static frontend host to serve `index.html` for `/verify-email`, `/login`, `/register`, and `/account` so direct email links and reloads resolve to the React app.

## Authentication storage

The backend currently returns a Bearer JWT and does not issue an HttpOnly cookie. The client keeps that access token in `localStorage` to restore login after reload, then verifies it with `/auth/me`. This is convenient for the current API but means injected same-origin JavaScript could read the token. A same-site HttpOnly cookie would reduce JavaScript access, but requires coordinated backend cookie, CSRF, and CORS changes. Passwords are held only in form state and verification tokens are submitted from the email link or entered by the user; neither is saved to browser storage.

University email verification proves mailbox access only. It does not establish active student enrolment.

## Checks

- `npm run build` — TypeScript check and production Vite build.
- `npm run lint` — ESLint.
- `npm test` — authentication form and session tests using Vitest.
