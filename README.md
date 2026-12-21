# biboystories

Monorepo for the biboystories mobile app and Railway API.

v1.0 ships **audio and text stories**. Each season has a language, and listening starts with a labeled voice advertisement, then inserts another voice ad mid-episode. A minimized player stays available while browsing. Video Stories are teased with a coming-soon waitlist. There is no live video player in this release.

## Packages

| Path | Role |
| :--- | :--- |
| `apps/mobile` | Expo React Native app (iOS and Android) |
| `services/api` | Node API for remote config and waitlist fallback |
| `supabase/migrations` | Postgres schema and RLS for `video_waitlist` |
| `apps/mobile/supabase/migrations` | Same migration, kept with the mobile package |

## Prerequisites

- Node.js 20+
- npm 10+
- Expo Go or a development build on a device / emulator
- Optional: a Supabase project and a Railway project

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

Without `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, the API stores waitlist rows in memory.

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
| `EXPO_PUBLIC_SUPABASE_URL` | For live waitlist writes | Supabase project URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | For live waitlist writes | Supabase anon key |
| `EXPO_PUBLIC_API_URL` | Recommended | Railway API URL for remote config |
| `EXPO_PUBLIC_EAS_PROJECT_ID` | For real Expo push tokens | EAS project UUID |
| `EXPO_PUBLIC_VIDEO_STORIES_STATUS` | Optional | Local fallback: `coming_soon` \| `beta` \| `live` |

If Supabase and the API are both unset, the waitlist still works on-device with AsyncStorage so the UI can be tested without accounts.

### API / Railway (`services/api/.env`)

| Name | Required | Purpose |
| :--- | :--- | :--- |
| `PORT` | Set by Railway | HTTP port |
| `VIDEO_STORIES_STATUS` | Optional | Remote flag, default `coming_soon` |
| `SUPABASE_URL` | For durable waitlist storage | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | For durable waitlist storage | Server-only service role key |
| `CORS_ORIGIN` | Optional | Allowed origin, default `*` |

## Supabase

1. Create a Supabase project.
2. Run `supabase/migrations/001_video_waitlist.sql` in the SQL editor.
3. Put the project URL and anon key in the mobile env.
4. Put the project URL and service role key in the Railway env.

Anonymous clients send `x-device-id`. RLS allows SELECT / INSERT / UPDATE / DELETE only when that header matches `video_waitlist.device_id`. Settings unsubscribe calls `unsubscribe_video_waitlist()` and clears `push_token` and `email`.

## Railway

This repo is Railway-ready. No live Railway or Supabase project is created from this environment.

Preferred isolated deploy:

1. Create a Railway project and connect this repository.
2. Set the service **Root Directory** to `/services/api`.
3. Set **Config file path** to `/services/api/railway.json`.
4. Start command: `npm run start` (builds with `npm install && npm run build`).
5. Add the API env vars above.

Shared-monorepo alternative: keep Root Directory `/` and use the root `railway.json`:

- Build: `npm ci && npm run build --workspace=@biboystories/api`
- Start: `npm run start --workspace=@biboystories/api`
- Healthcheck: `/health`

Accounts needed: Railway, and Supabase if waitlist rows should persist.

## Typecheck

```bash
npm run typecheck
```
