# RoofPass (working title)

Pre-loss roof health and annual maintenance records for an insurance agency, the homeowner, and a local roofing partner. RoofPass does not file claims, appraise losses, route disputes, or promise a premium credit a carrier has not already filed.

The name is a working title. Rename it whenever you want.

## Demo

No login. Use the role switcher:

- **Agent** — Bayou Heritage Insurance, Ascension Parish. Book grades, 60–90 day renewals, aerial-risk flags, Roof Health Pass invites, and an underwriting-proof certificate.
- **Homeowner** — grade, roof age, tune-up window, 20-point checklist, photos, and the certificate.
- **Partner** — Cypress Roofing Service Division, Gonzales / Baton Rouge. Dispatch queue and the 20-point tune-up form. Filing it updates the grade for the agent and the homeowner.

Five Louisiana homes are seeded when the database is empty: grades A, B, C, and D, plus a pending invite 75 days before renewal.

## Run

Node.js 22.5 or newer.

```bash
npm install
npm test
npm run build
npm start
```

Open http://localhost:8787

`npm start` listens on `0.0.0.0` and `PORT` (default `8787`).

## Data

- SQLite file: `data/roofpass.sqlite` (`ROOFPASS_DB`)
- Uploads: `data/uploads` (`ROOFPASS_UPLOADS`)

Photos are stored with `multer`. Health check: `GET /api/health`.

## Render

`render.yaml` is a web service with health check `/api/health`. SQLite and uploads sit on a persistent disk at `/var/roofpass` because Render’s filesystem is otherwise wiped on restart. A disk requires a paid instance and keeps the service on one machine. The disk is not available during the build.

Build: `npm ci --include=dev && npm run build`  
Start: `npm start`
