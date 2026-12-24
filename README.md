# SharePlate

SharePlate is a one-city food-sharing pilot. Neighbors can post surplus food, request a pickup, and coordinate through a privacy-conscious claim flow. The project includes a React single-page web client and an Express API backed by MongoDB.

> **Hosting note:** The root `vercel.json` configures the React Client and Express API as Vercel Services in one project. MongoDB remains an external managed database such as MongoDB Atlas; it is not a Vercel service.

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
| API | Node.js, Express, Mongoose | `http://localhost:5000` | Vercel Service named `api`, rooted at `Server` |
| Database | MongoDB | Your local/managed MongoDB URL | MongoDB Atlas recommended for hosted use |
| Email | Nodemailer over SMTP | Optional locally | SMTP needed for reset links and notifications |

The browser sends credentialed requests to the public `/api` route on the same Vercel origin. The Vercel rewrite forwards those requests to the API Service while preserving the `/api` path. The app uses an HttpOnly, SameSite=Lax session cookie and CSRF tokens. MongoDB is reached only by the API Service. No service binding is needed: the browser calls the API through its public rewrite, and no server-side service calls another Vercel Service.

## Repository layout

```text
.
├── Client/                  # React/Vite application, tests, and local dev proxy
├── Server/                  # Express API, tests, migration script, Render config
├── vercel.json              # Vercel Services, service roots, and public rewrites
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

## Vercel Services deployment

The root `vercel.json` is the project configuration. Import the repository with the **repository root** as the Vercel project root; do not set it to `Client`, because the configuration references both `Client` and `Server`.

The proposed service names and public paths are:

| Service | Root | Public route | Purpose |
| --- | --- | --- | --- |
| `client` | `Client` | `/(.*)` catch-all | Vite SPA |
| `api` | `Server` | `/api/(.*)`, `/health`, and `/ready` | Express API and probes |

`/api/(.*)` is listed before the Client catch-all. Vercel preserves the original path, so Express continues receiving `/api/...`. `/health` and `/ready` are routed to the API. There are no internal-only services or service bindings: browser requests need the public API route, while the API connects to MongoDB Atlas directly.

1. Import the GitHub repository into Vercel and choose the desired deployment branch.
2. Keep the Vercel project root at the repository root. The per-service settings in `vercel.json` build `Client` with Vite and run the Express API from `Server/src/server.js`.
3. Configure the required environment variables for the API, listed below. Vercel Services share project environment variables. Do not prefix secrets with `VITE_`; only `VITE_*` values are intentionally exposed to the Client build.
4. Add a custom domain and test the deployment. Set `CLIENT_ORIGIN` to the exact HTTPS Vercel origin and `CLIENT_URL` to the HTTPS frontend URL used by password-reset links.
5. Test registration and sign-in, session persistence, logout, listing and claim flows, password reset, health/readiness endpoints, and public/private pickup details. Use a separate staging database and credentials for previews.

Because the API uses SameSite=Lax cookies, prefer the Vercel frontend and API under the same registrable domain if using separate hostnames (for example, `share.example.com` and `api.share.example.com`). Configure exact CORS origins, HTTPS, and Atlas network access for the Vercel API's outbound connections. Do not allow database access from all IP addresses as a shortcut.

The API connects to MongoDB on demand and reuses the connection within a warm function instance. MongoDB is external to Vercel and must remain reachable from the API runtime.

The API currently uses in-memory rate-limit counters. Vercel function instances do not share that memory, so these limits are not a global throttle across scaled or cold instances. Add a shared rate-limit store or configure suitable Vercel Firewall protections before relying on them for production abuse prevention.

## Alternative API hosting on Render

`Server/render.yaml` remains available for running the Express API on Render instead of as a Vercel Service. Create a Render Blueprint and set its Blueprint path to `Server/render.yaml`. It configures:

- Root directory: `Server`
- Build command: `npm ci`
- Start command: `npm start`
- Health check: `/ready`

If using this alternative, set the Client's `VITE_API_BASE_URL` to the Render API URL ending in `/api` and configure the API's `CLIENT_ORIGIN` for the Vercel site. A Vercel internal service rewrite cannot reach a separate Render service.

## Required API environment variables

Set these in the Vercel project's environment settings for the intended deployment environment, or in the Render dashboard if using Render. Do not store production secrets in the repository.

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
| `TRUST_PROXY` | Set to `true` behind Vercel or Render's proxy |
| `LOG_LEVEL` | `info` for the pilot |

Production startup requires MongoDB, exact HTTPS `CLIENT_ORIGIN`, HTTPS `CLIENT_URL` whose origin is allowed, SMTP settings, and `PICKUP_AREAS`. Configure Atlas with a dedicated least-privilege database user, TLS, backups, and a tested restore procedure. Do not make the database generally reachable from the internet; configure network access for the selected API hosting plan.

Render supplies `PORT`; the Vercel Express Service is invoked as a function and does not need a listening port.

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
