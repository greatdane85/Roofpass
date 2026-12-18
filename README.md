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

With `DATA_DIR` unset, the app uses `./data` next to this project:

- SQLite file: `data/roofpass.sqlite`
- Uploads: `data/uploads`

Set `DATA_DIR` to keep both somewhere else. Photos are stored with `multer`. Health check: `GET /api/health`.

## Render

`render.yaml` is a free Node 22 web service. It does not mount a disk. `DATA_DIR` is left unset, so the service uses `./data`. Render clears that directory on every deploy, restart, and spin-down, and the demo seed comes back on the next start. Free web services also sleep after 15 minutes without traffic.

Build: `npm ci --include=dev && npm run build`  
Start: `npm start`
