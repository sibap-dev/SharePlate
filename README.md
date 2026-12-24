# SharePlate

## Problem Statement

Edible surplus food is often discarded while people nearby may be looking for food. Sharing it informally can be difficult because people need a simple way to discover available food and coordinate a pickup without exposing private details publicly.

## How SharePlate Helps

SharePlate gives neighbors a shared place to post surplus food, browse listings, and request a pickup. Owners can review requests, and detailed pickup instructions remain private to the owner and the accepted claimant. This helps make local food sharing easier to coordinate while respecting participants' privacy.

**Live site:** [shareplate-wine.vercel.app](https://shareplate-wine.vercel.app/)

SharePlate is a one-city food-sharing pilot. Neighbors can post surplus food, request a pickup, and coordinate through a privacy-conscious claim flow. The project includes a React single-page web client and an Express API backed by MongoDB.

> **Hosting note:** Vercel hosts the React Client. The Express API runs as a separate Render service, and MongoDB remains an external managed database such as MongoDB Atlas.

## Features

- Browse, search, and filter public food listings.
- Create, edit, and delete your own listings.
- Request listings, review incoming claims, and mark accepted pickups complete.
- Keep detailed pickup instructions private from the public listing; show them to the owner and accepted claimant.
- Report listings and provide moderator workflows for reports and listing visibility.
- Register and sign in with email and password. **Email verification is not currently required.**
- Use server-managed sessions, HttpOnly cookies, CSRF protection, and role-based moderator routes.
- Request a password reset by email. Password-reset and account/claim notifications require SMTP; registration does not.
- Use safety, privacy, and terms information pages. These are project templates and need local review before launch.

## Architecture

| Component | Technology | Local address | Hosting setup |
| --- | --- | --- | --- |
| Web client | React, Vite, React Router | `http://localhost:5173` | Vercel Service named `client`, rooted at `Client` |
| API | Node.js, Express, Mongoose | `http://localhost:5000` | Render web service rooted at `Server` |
| Database | MongoDB | Your local/managed MongoDB URL | MongoDB Atlas recommended for hosted use |
| Email | Nodemailer over SMTP | Optional locally | SMTP needed for reset links and notifications |

The browser sends credentialed requests to `/api` on the Vercel origin. A Vercel external rewrite proxies those requests to Render while preserving the `/api` path, keeping browser requests same-origin for the HttpOnly, SameSite=Lax session cookie and CSRF flow. Render connects to MongoDB Atlas. No service binding is used.

## Repository layout

```text
.
├── Client/                  # React/Vite application, tests, and local dev proxy
├── Server/                  # Express API, tests, and migration script
├── vercel.json              # Vercel Client service and API proxy rewrites
├── render.yaml              # Render API Blueprint
├── .github/workflows/ci.yml # Test, build, and dependency-audit workflow
└── README.md
```

## Requirements

- Node.js 22.x and npm.
- MongoDB for local API use, or a reachable MongoDB-compatible URI.
- An SMTP account only if testing password reset or email notifications.

Install dependencies independently in both project folders. Each folder has its own `package.json` and lockfile; there is no root npm workspace.

## Local development

### 1. Configure and run the API

In PowerShell:

```powershell
Copy-Item Server\.env.example Server\.env
```

Set at least these values in `Server/.env` for development:

```dotenv
MONGO_URI=mongodb://127.0.0.1:27017/shareplate
PORT=5000
NODE_ENV=development
CLIENT_ORIGIN=http://localhost:5173
CLIENT_URL=http://localhost:5173
```

`CLIENT_ORIGIN` is the browser origin allowed by CORS. `CLIENT_URL` is used when generating password-reset links. Email verification is disabled, so neither value needs to be configured for an SMTP registration message; SMTP is only used by reset and notification flows.

Install and start the API:

```powershell
npm --prefix Server install
npm --prefix Server run dev
```

The API listens on `http://localhost:5000`. `GET /health` checks that the process is responding; `GET /ready` reports whether MongoDB is connected.

### 2. Configure and run the web client

In a second PowerShell window:

```powershell
Copy-Item Client\.env.example Client\.env
```

The example environment file sets the relative API path. The Vite development server proxies `/api` to the local API:

```dotenv
VITE_API_BASE_URL=/api
```

Install dependencies and start Vite:

```powershell
npm --prefix Client install
npm --prefix Client run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`).

### Optional SMTP setup

To test password reset or account/claim notifications, configure these in `Server/.env`:

```dotenv
SMTP_HOST=
SMTP_PORT=
SMTP_SECURE=
SMTP_USER=
SMTP_PASS=
EMAIL_FROM=
```

Use the settings from a real SMTP provider or a local SMTP service. For port 587, set `SMTP_SECURE=false` and use a server that supports STARTTLS. For implicit-TLS port 465, set `SMTP_SECURE=true`. Do not commit `.env` files or place real credentials in `.env.example`.

## API overview

All application endpoints are under `/api`. The API applies input validation and rate limits; state-changing authenticated requests also require a valid session and CSRF token.

| Area | Main operations |
| --- | --- |
| Authentication | Register, log in, inspect the current session, log out, request/reset a password, delete your account |
| Listings | Browse with filters and cursor pagination, retrieve details, list configured pickup areas, create/update/delete owned listings |
| Claims | Request a listing, view your claims or an owner's incoming claims, accept/decline, complete an accepted pickup |
| Reports | Report a public listing |
| Moderation | View reports, resolve/dismiss reports, hide/restore listings; moderator/admin access only |

The API exposes `GET /health` and `GET /ready` outside `/api` for service health/readiness probes. Public listing data contains a coarse pickup area; detailed pickup instructions are restricted to the listing owner and accepted claimant.

## Tests and production build

Run the Server and Client test suites and build the production Client bundle:

```powershell
npm --prefix Server test
npm --prefix Client test
npm --prefix Client run build
```

The Client build is written to `Client/dist`. The CI workflow in `.github/workflows/ci.yml` runs on pull requests and pushes to `main`; it installs from the lockfiles, runs both test suites, builds the Client, and audits production dependencies. High-severity dependency audit findings fail the workflow and should be resolved before release.

## Vercel Client deployment

The root `vercel.json` defines the Vercel `client` service from `Client/`. Import the repository with the **repository root** as the Vercel project root; do not set it to `Client`.

The Client is public on all paths other than the API and health routes. Vercel proxies `/api/:path*`, `/health`, and `/ready` to `https://shareplate-api-8f67.onrender.com`.

1. Import the GitHub repository into Vercel and select the deployment branch.
2. Keep the project root at the repository root. Do not override per-service build settings from `vercel.json`.
3. Set `VITE_API_BASE_URL=/api` in Vercel if you want to make the same-origin API path explicit. It is not secret.
4. Confirm the deployment domain, for example `https://shareplate-wine.vercel.app`; use that exact HTTPS origin for the Render `CLIENT_ORIGIN` and `CLIENT_URL`.
5. Test registration/sign-in, session persistence, logout, listing and claim flows, password reset, and public/private pickup details after the Render API is connected.

The external rewrite keeps browser requests same-origin while the API runs separately. Do not set `VITE_API_BASE_URL` to the raw Render host unless you also reconfigure cookie and cross-origin behavior.

## Render API deployment

The root `render.yaml` defines the API web service. Create a Render Blueprint from the repository root; Render detects this file automatically. It configures:

- Root directory: `Server`
- Instance plan: `free`
- Build command: `npm ci`
- Start command: `npm start`
- Health check: `/ready`

Set the following environment variables in the Render dashboard. Do not store production secrets in the repository.

| Variable | Required hosted value |
| --- | --- |
| `NODE_ENV` | `production` |
| `MONGO_URI` | MongoDB Atlas connection string; secret |
| `CLIENT_ORIGIN` | Exact HTTPS frontend origin, without a path or trailing slash; comma-separated origins are supported |
| `CLIENT_URL` | HTTPS frontend base URL for password-reset links; its origin must be listed in `CLIENT_ORIGIN` |
| `SMTP_HOST`, `SMTP_PORT` | SMTP provider host and port |
| `SMTP_SECURE` | `true` for implicit TLS, `false` for STARTTLS |
| `SMTP_USER`, `SMTP_PASS` | SMTP credentials; secret |
| `EMAIL_FROM` | Verified sender address |
| `PICKUP_AREAS` | Comma-separated coarse public neighborhood labels, never street addresses |
| `TRUST_PROXY` | Set to `true` behind Render's proxy |
| `LOG_LEVEL` | `info` for the pilot |

Production startup requires MongoDB, exact HTTPS `CLIENT_ORIGIN`, HTTPS `CLIENT_URL` whose origin is allowed, SMTP settings, and `PICKUP_AREAS`. Configure Atlas with a dedicated least-privilege database user, TLS, backups, and a tested restore procedure. Do not make the database generally reachable from the internet; configure network access for the selected API hosting plan.

Render supplies `PORT`. For Atlas Network Access, add the published outbound IP ranges for the Render service's region, or use dedicated outbound IPs if configured. These regional ranges are shared with other Render services; do not allow all internet addresses.
The Free web service can spin down when idle, so its first request after inactivity may be delayed.

The API uses in-memory rate-limit counters, which are local to the Render process. If the service is scaled to multiple instances, use a shared rate-limit store before relying on the limits as a global throttle.

## Data migration and rollback

Before any migration, take and verify an Atlas backup or export and practice restoring it into a separate staging database. The legacy listing migration is dry-run by default:

```powershell
$env:MONGO_URI = "<staging connection string>"
node Server/scripts/migrate-legacy-listings.js
```

Review the matched count and IDs. Only after a reviewed backup and explicit approval should the script be run with `--apply` against the intended database. The migration keeps legacy locations private and listings unpublished; assign ownership and a coarse public pickup area through a separately reviewed process before republishing.

To roll back, restore the pre-migration backup into a separate database and point the staging API at that restored database. Do not overwrite production data as a first recovery step.

## Security and launch checklist

- Keep all `.env` files, API keys, database credentials, SMTP credentials, and session secrets out of GitHub. Rotate credentials immediately if they are exposed.
- Configure Atlas backups and test a restore to a separate database.
- Review production dependency audit findings and require clean production audits before launch. The CI audit steps intentionally fail on high-severity findings; do not bypass that gate.
- Use staging accounts and a staging database to test registration without email verification, login/logout, password reset, listing create/edit/delete, claim request/accept/decline/completion, reports and moderation, account deletion, and public-versus-private pickup detail visibility.
- Provision moderator accounts securely outside public registration. Confirm ordinary users cannot access moderation routes.
- Confirm HTTPS, exact CORS origin, email links, cookie behavior, health/readiness probes, provider logs, and restore procedure on staging.
- Monitor API, hosting, database, and email-provider health, logs, database capacity, delivery, and rate-limit errors. Do not log passwords, tokens, email content, or private pickup instructions.
- Review the food-safety guidance for the launch city. Have qualified local counsel review the Terms and Privacy pages, replace all placeholder contacts/provider details, and confirm location-specific policy requirements. The provided copy is a template, not legal advice or a claim of regulatory compliance.
- Complete a pilot capacity check before increasing traffic or expanding beyond the initial city.

### Known dependency audit gate

The last reported production dependency audits found high/critical advisories in the Server dependency tree and a high advisory in the Client dependency tree. Suggested automatic fixes crossed major versions, so review and update affected dependencies deliberately, then rerun the tests, build, and both production audits. Until clean audits are confirmed, treat production launch as blocked; hosting and network controls are not substitutes for dependency updates.
