# Deploying biboystories to Railway

Railway runs two things: the Node API (`services/api`) and a Postgres database. The mobile app is built with EAS and only needs the API's public URL.

```
Mobile app ──HTTPS──▶ Railway: biboystories-api ──private network──▶ Railway: Postgres
```

## 1. Prerequisites

- A [Railway](https://railway.com) account. The Hobby plan is enough.
- This repo on GitHub (`overlight666/biboystories`), with the Railway GitHub app allowed to read it.
- For the mobile build: an [Expo](https://expo.dev) account.

## 2. Create the project and database

1. In Railway, click **New Project → Deploy PostgreSQL**. Railway creates a service named `Postgres` and fills in its variables (`DATABASE_URL`, `DATABASE_PUBLIC_URL`, `PGPASSWORD`, …) automatically.
2. Leave the database's variables alone. The API reads them through a reference variable (step 4).

## 3. Add the API service

1. In the same project, click **New → GitHub Repo** and pick `overlight666/biboystories`.
2. Open the new service's **Settings** and set:

| Setting | Value |
| :--- | :--- |
| Source → Branch | The branch to deploy, e.g. `main` |
| Source → Root Directory | `/services/api` |
| Config-as-code → Railway Config File | `/services/api/railway.json` |

The config file path must be the full path from the repo root. Railway does not look inside the Root Directory for it.

`services/api/railway.json` then supplies the rest: build `npm ci && npm run build`, start `npm run start` (applies pending database migrations, then starts the server), health check `/health`, restart on failure, and redeploy only when `services/api/**` changes.

3. Optionally rename the service to `biboystories-api`.

## 4. API environment variables

Open the API service's **Variables** tab and add:

| Variable | Value | Where it comes from |
| :--- | :--- | :--- |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` | Type it exactly like this. Railway swaps in the Postgres service's private connection string. If you renamed the database service, use that name instead of `Postgres`. |
| `VIDEO_STORIES_STATUS` | `coming_soon` | Your choice: `coming_soon`, `beta` or `live`. The app reads it from `GET /config`. |
| `CORS_ORIGIN` | `*` | Only matters for the web build. Native iOS/Android apps ignore CORS. |

Do not set:

- `PORT`. Railway injects it.
- `DATABASE_SSL`. The private network (`postgres.railway.internal`) does not use TLS.

Click **Deploy** (or **Apply changes**) after adding variables.

## 5. Public URL

API service → **Settings → Networking → Public Networking → Generate Domain**. Railway asks for the port; leave the suggested one (the value of `PORT`). You get a URL like:

```
https://biboystories-api-production.up.railway.app
```

This is the value for `EXPO_PUBLIC_API_URL` in the mobile app.

Do not generate a public domain for the Postgres service. Only the API needs to reach it.

## 6. Verify

```bash
API=https://biboystories-api-production.up.railway.app

curl $API/health
# {"ok":true,"service":"biboystories-api","persistence":"postgres"}

curl $API/config
# {"video_stories_status":"coming_soon","banner_visible":true,"soon_badge":true}

curl -X POST $API/waitlist/upsert \
  -H 'Content-Type: application/json' \
  -d '{"device_id":"deploy-test-0001","email":"you@example.com","platform":"ios"}'

curl "$API/waitlist/me?device_id=deploy-test-0001"
```

- `"persistence":"memory"` means `DATABASE_URL` is missing on the API service. Data would be lost on every restart.
- The deploy log should end with `biboystories-api listening on <port> (postgres persistence)`.
- The deployment's **Deploy Logs** should show `biboystories-api migrate: applied 001_video_waitlist.sql` on the first deploy and `database is up to date` after that.
- Check the `video_waitlist` table under Postgres service → **Database → Data**, and delete the test row there.

## 7. Mobile app configuration

### Local development (`apps/mobile/.env`)

```bash
cp apps/mobile/.env.example apps/mobile/.env
```

| Variable | Value | Where it comes from |
| :--- | :--- | :--- |
| `EXPO_PUBLIC_API_URL` | `https://biboystories-api-production.up.railway.app` | Step 5. No trailing slash needed. |
| `EXPO_PUBLIC_EAS_PROJECT_ID` | A UUID | Run `npx eas-cli@latest init` in `apps/mobile`; it prints the ID and writes it to `app.json` → `extra.eas.projectId`. Also visible at expo.dev → your project → **Overview**. |
| `EXPO_PUBLIC_VIDEO_STORIES_STATUS` | `coming_soon` | Optional offline fallback when `/config` can't be reached. |

Restart Metro with `npm start -- --clear` after changing `.env`. `EXPO_PUBLIC_*` values are compiled into the JavaScript bundle, so they're public. Never put secrets in them.

### Store / EAS builds

EAS cloud builds don't read your local `.env`. Set the values in EAS:

```bash
cd apps/mobile
npx eas-cli@latest init                 # once, links the Expo project
npx eas-cli@latest build:configure      # once, creates eas.json
npx eas-cli@latest env:create --environment production \
  --name EXPO_PUBLIC_API_URL \
  --value https://biboystories-api-production.up.railway.app \
  --visibility plaintext
npx eas-cli@latest build --platform all --profile production
```

The EAS project ID doesn't need an env var in EAS builds because `eas init` writes it into `app.json`.

Push notifications need a development or store build on a real device. Android push does not work in Expo Go.

## 8. Local development against Railway's database (optional)

The private `DATABASE_URL` only works inside Railway. From your machine, use the public proxy:

1. Postgres service → **Variables** → copy `DATABASE_PUBLIC_URL` (looks like `postgresql://postgres:…@….proxy.rlwy.net:12345/railway`).
2. In `services/api/.env`:

```bash
DATABASE_URL=postgresql://postgres:…@….proxy.rlwy.net:12345/railway
DATABASE_SSL=true
```

3. `npm run api`

Using the production database from your laptop is risky. Prefer a separate Railway environment (**Project → Environments → New**) or a local Postgres.

## 9. Operations

- **Launching video stories:** change `VIDEO_STORIES_STATUS` to `beta` or `live` on the API service. No app release needed.
- **Deploys:** pushing to the connected branch redeploys when `services/api/**` changes. Changes to the mobile app don't redeploy the API.
- **Logs:** service → **Deployments → View logs**, or `railway logs` with the [Railway CLI](https://docs.railway.com/guides/cli).
- **Backups:** Postgres service → **Backups** (available on paid plans).
- **Schema changes:** add a new numbered file such as `services/api/migrations/002_add_column.sql` and push. `npm run start` applies it once in a transaction before the server starts, and records it in `schema_migrations`. Never edit a migration that has already been applied; add a new one. If it fails, the server never starts, the health check fails, and Railway keeps the previous deployment running.

## Alternative: deploy from the repo root

If you leave **Root Directory** empty, Railway uses the root `railway.json`, which builds only the API workspace. It works, but Railway uploads and may install the whole monorepo, including the Expo app, so builds are slower. Prefer the `/services/api` setup above.

## Troubleshooting

| Symptom | Fix |
| :--- | :--- |
| Build runs `expo` or fails on React Native packages | Root Directory isn't `/services/api`, or the config file path is wrong. |
| Health check fails, logs show `ECONNREFUSED` or `ENOTFOUND postgres.railway.internal` | `DATABASE_URL` points to the wrong service name, or the API and database are in different projects/environments. |
| Logs show `self-signed certificate` or `SSL` errors | Remove `DATABASE_SSL` on Railway; it's only for the public proxy. |
| `/health` shows `memory` | `DATABASE_URL` isn't set on the API service. |
| App never syncs | `EXPO_PUBLIC_API_URL` wasn't set when the bundle was built. Restart Metro with `--clear`, or set it in EAS and rebuild. |
