# StockRoom — Inventory Core

Phase 1 foundation for Zenmark Digital. This repository contains the new
`api/` and `web/` application alongside the original
`Backend-Inventory_Core/` and `Frontend-Inventory_Core/` projects.

## Requirements

- Node.js 22+
- npm
- Docker Desktop with Docker Compose

## Local setup

```powershell
docker compose up -d postgres redis
Copy-Item api\.env.example api\.env
Set-Location api
npm ci
npm run db:generate
npm run db:migrate
npm run dev
```

In another terminal:

```powershell
Set-Location web
npm ci
npm run dev
```

The API health check is at <http://localhost:4000/healthz>; Vite runs at
<http://localhost:5173>. To process background inventory events, run
`npm run worker` from `api/`.

Run API integration tests against the local PostgreSQL database with `npm test`
from `api/`. The tenant-isolation test uses disposable fixture organizations
and removes them after completion.

## Phase 1 architecture

- `api/prisma/schema.prisma` defines tenant-scoped organizations, memberships,
  locations, items, serialized units, inventory events, and service
  tickets, counts, and count-linked inventory adjustments. Composite tenant
  foreign keys prevent cross-organization relations.
- Every protected API route requires a signed bearer token and confirms the
  user's organization membership. Unit and ticket queries are scoped to that
  organization.
- Inventory counts are available at `/api/counts` and `/api/v1/counts`.
  `siteId` refers to a location ID. Counts snapshot active unit quantity plus
  adjustment-ledger deltas; exact matches are approved without a movement,
  while discrepancies require approval before a signed adjustment is written.
- A unit has one current state and location. Serial number and IMEI are unique
  per organization; database constraints require at least one identifier.
- Demo-to-sale transitions require a `USED` sale condition. Faulty service
  tickets move units to a service-centre location and return them through an
  explicit workflow.
- Redis/BullMQ handles asynchronous inventory events, while Socket.IO rooms are
  isolated by organization.

## Environment

Copy `api/.env.example` to `api/.env`. Never commit `.env` files or production
secrets. Local PostgreSQL/Redis defaults are defined in the root
`docker-compose.yml`. Copy `web/.env.example` to `web/.env` if the API runs on
a non-default URL. The auth module verifies bearer tokens; connect an identity
provider that issues signed tokens with `sub` and `organizationId` claims before
using protected routes.

## Deploy to Render

The root `render.yaml` defines the API, static web app, background worker,
PostgreSQL database, and private Key Value instance. To deploy:

1. Push this repository to GitHub.
2. In the [Render Dashboard](https://dashboard.render.com/), create a new
   Blueprint and select this repository.
3. Review the services and current pricing, then apply the Blueprint.
   The API and worker use paid instances, and the database and Key Value use
   persistent paid plans; creating the Blueprint can incur charges.
4. Wait for the services to deploy, then open the `stockroom-web` URL.

The Blueprint generates `JWT_SECRET`, runs Prisma migrations before deploying
the API, and connects the services using Render's private network. The
frontend API URL and API CORS origin are linked to the deployed service URLs.

## CI

GitHub Actions runs API and web builds plus PostgreSQL-backed API integration
tests on pushes and pull requests. The integration suite includes automated
cross-tenant read/write isolation checks for inventory, service tickets, and
counts.
