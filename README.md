# Service Usage Dashboard

Full-stack operations dashboard for request volume, reliability, latency, and cost across the eight services in `service-usage.json`.

## Local development

Requires Node.js 22 or newer and Docker Compose for the container workflow. Copy `.env.example` to `.env`; add development Clerk keys and a random `USAGE_API_TOKEN` of at least 32 characters. Generate a token with:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Start the API and frontend together with `docker compose up --build`, then open `http://localhost:3001`. Clerk development keys are required for sign-in; Compose passes the same API token to the backend and the frontend server-side proxy.

For development without Docker, copy the root `.env.example` to `.env` for the API and `frontend/.env.example` to `frontend/.env` for Next.js; use the same token and Clerk development keys in both. Set `USAGE_API_URL=http://localhost:3000` in `frontend/.env`. Start the API from the repository root with `npm install` and `npm run dev`; in another terminal, run `npm install` and `npm run dev` from `frontend/`. The API listens on port 3000 and the frontend on port 3001. Compose maps the frontend to `WEB_PORT` (default 3001). The API supports `USAGE_DATA_PATH` to load another compatible JSON file.

## Checks

- `npm run build` compiles the API.
- `npm test` runs the API tests.
- `npm run build:web` builds the frontend for production.
- `npm run test:web` runs the frontend and proxy tests.

## Usage API

`GET /api/usage?period=7d|15d|30d&service=<service-id>` requires `Authorization: Bearer <token>`. The period defaults to `7d`; service is optional and case-insensitive. Windows are inclusive and end at the latest date in the loaded data. `GET /health` returns a minimal health status for Render.

The response includes `window`, `filter`, supported `services`, an overall `summary`, `byService` rollups, and `daily` date/service points. Counts and costs are summed, `errorRate` is a fraction, and latency is reported as `maxObservedP95Ms`, never as a recomputed percentile. Exact duplicate records are removed; normalized service/day collisions combine additive metrics and use the maximum available p95.

## Deployment

### Render API

Deploy the repository using the included `render.yaml` Blueprint (Docker web service). Configure `USAGE_API_TOKEN` as a Render secret; Render supplies `PORT` and checks `/health`.

### Vercel frontend

Create a Vercel project with `frontend/` as its Root Directory. Configure these environment variables for each deployment environment:

- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` - Clerk publishable key; public by design.
- `CLERK_SECRET_KEY` - Clerk secret key; keep server-side only.
- `USAGE_API_URL` - Render service base URL, such as `https://service-usage-api.onrender.com`.
- `USAGE_API_TOKEN` - the same secret configured on Render; only the server-side proxy uses it.

Configure Clerk's allowed redirect/origin URLs for the Vercel deployment and local `http://localhost:3001`. Any account allowed to sign in to this Clerk application can view the dashboard. Do not commit `.env` files or pass secrets as Docker build arguments. Grant access to secrets only to the services that need them.
