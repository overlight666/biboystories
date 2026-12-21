# biboystories

Monorepo for the biboystories mobile app and Railway API.

v1.0 ships **audio and text stories**. Each season has a language and its own randomly assigned narrator voice (regenerate with `npx tsx apps/mobile/scripts/generate-story-audio.ts`, which needs `pip install edge-tts`). Ads are served by Google AdMob banners and a frequency-capped interstitial. A minimized player stays available while browsing. Video Stories are teased with a coming-soon waitlist. There is no live video player in this release.

## Packages

| Path | Role |
| :--- | :--- |
| `apps/mobile` | Expo React Native app (iOS and Android) |
| `services/api` | Node API for remote config and the waitlist, backed by Railway Postgres |
| `services/api/migrations` | Postgres migrations, applied by `npm run start` on every deploy |

## Prerequisites

- Node.js 20+
- npm 10+
- Expo Go or a development build on a device / emulator
- Optional: a Railway project with a Postgres database (or any local Postgres)

## Install

```bash
npm install
```

Copy env files:

```bash
cp apps/mobile/.env.example apps/mobile/.env
cp services/api/.env.example services/api/.env
```

## Run the API locally

```bash
npm run api
```

The service listens on `PORT` (default `3000`) and exposes:

- `GET /health`
- `GET /config` — `{ video_stories_status: 'coming_soon' | 'beta' | 'live' }`
- `POST /waitlist/upsert`
- `GET /waitlist/me?device_id=...`
- `POST /waitlist/unsubscribe`

`npm run api` loads `services/api/.env`, applies pending migrations, then starts the server with reload. Without `DATABASE_URL`, the API stores waitlist rows in memory and migrations are skipped. To migrate without starting the server, run `npm run migrate:dev --workspace=@biboystories/api`.

## Run the mobile app

```bash
npm start
```

Then:

- **Android:** press `a`, run `npm run android`, or scan the QR code with Expo Go. Push notifications on Android need a development build (`npx expo run:android` or EAS), because Expo Go dropped Android remote push in SDK 53+.
- **iOS:** press `i` on macOS with Xcode, run `npm run ios`, or open the project in Expo Go. A physical device or recent iOS simulator is required to mint a push token.

Display name and slug: `biboystories`. iOS bundle identifier and Android package: `com.biboystories.app`.

Push permission is requested only after the user taps **Notify Me**. If permission is denied, the UI shows an inline email field so the user can still join with no login.

## Environment variables

### Mobile (`apps/mobile/.env`)

| Name | Required | Purpose |
| :--- | :--- | :--- |
| `EXPO_PUBLIC_API_URL` | For live waitlist writes | Railway API URL for remote config and waitlist sync |
| `EXPO_PUBLIC_EAS_PROJECT_ID` | For real Expo push tokens | EAS project UUID |
| `EXPO_PUBLIC_VIDEO_STORIES_STATUS` | Optional | Local fallback: `coming_soon` \| `beta` \| `live` |

If the API URL is unset, the waitlist still works on-device with AsyncStorage so the UI can be tested without accounts.

### API / Railway (`services/api/.env`)

| Name | Required | Purpose |
| :--- | :--- | :--- |
| `PORT` | Set by Railway | HTTP port |
| `VIDEO_STORIES_STATUS` | Optional | Remote flag, default `coming_soon` |
| `DATABASE_URL` | For durable waitlist storage | Postgres connection string, e.g. `${{Postgres.DATABASE_URL}}` on Railway |
| `DATABASE_SSL` | Optional | `true` when connecting over Railway's public proxy or another TLS-only host |
| `CORS_ORIGIN` | Optional | Allowed origin, default `*` |

## Railway Postgres

1. In the Railway project, click **New → Database → PostgreSQL**.
2. On the API service, add the variable `DATABASE_URL=${{Postgres.DATABASE_URL}}` (uses Railway's private network, no TLS needed).
3. Deploy. `npm run start` first applies any new file in `services/api/migrations/` once, records it in `schema_migrations`, then starts the server. If a migration fails, the server doesn't start, the health check fails, and the previous deployment keeps serving traffic.

For local development against the Railway database, use the Postgres service's `DATABASE_PUBLIC_URL` as `DATABASE_URL` and set `DATABASE_SSL=true`.

The mobile app never connects to Postgres directly. It sends its on-device `device_id` to the API, which owns all reads and writes. Settings unsubscribe calls `POST /waitlist/unsubscribe`, which clears `push_token` and `email`.

## Railway

Full step-by-step guide, including every env value and where to find it: [`docs/DEPLOY_RAILWAY.md`](docs/DEPLOY_RAILWAY.md).

Short version:

1. Create a Railway project with a PostgreSQL database.
2. Add a service from this GitHub repo with **Root Directory** `/services/api` and **Railway Config File** `/services/api/railway.json`.
3. Set `DATABASE_URL=${{Postgres.DATABASE_URL}}` and `VIDEO_STORIES_STATUS=coming_soon` on the API service.
4. Generate a public domain and use it as `EXPO_PUBLIC_API_URL` in the mobile app.

`services/api` has its own `package-lock.json`, so the isolated build installs only the API's dependencies. The root `railway.json` is a fallback for deploying from the repo root.

## Typecheck

```bash
npm run typecheck
```
