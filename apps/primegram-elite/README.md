# Primegram Elite

A small, data-saving version of Primegram X for low-end phones. It uses Primegram X's own backend
(the same Supabase project), so people sign in with their Primegram X accounts and see the same content.

- Preact instead of React, plain CSS, no 3D, glass or blur effects.
- Hash routes (`#/feed`), so it runs from `/elite/` on the website and inside an Android app without rewrites.

## How it compares (measured December 2026)

Both apps built from source and opened signed out on a simulated cheap phone (processor 6x slower, 3G-speed connection):

| | Primegram X | Primegram Elite |
|---|---|---|
| Downloaded on first open | 615 KB (44 files) | 48 KB (3 files) |
| First paint | 3.1 s | 0.5 s |
| Phone busy at start | 0.8 s | 0 s |
| Memory | 6.5 MB | 1.7 MB |

Scrolling a 60-post feed on the same slowed phone: 60 frames a second with no slow frames (posts off screen are not drawn).
Elite loads only the sign-in and data parts of the Supabase library (`@supabase/auth-js`, `@supabase/postgrest-js`), not
the whole of `@supabase/supabase-js`. The code is built for Chrome 70 and newer (Android phones from 2018 onwards).

## Run it

```sh
npm install
npm run dev
```

`npm run build:web` builds the website into `../../elite` (served at `/elite/`). `npm run build:app` builds into `build/assets` for the Android app.
Leave `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` unset to use Primegram X's live project.

## What works

Sign in (email or phone with password, as in Primegram X), email sign-up with a code, password reset by code, and
looking around without signing in. Home feed (no stories, no 18+, blocked people hidden), likes, comments, share link,
delete own post, profiles with follow, and posting a photo, video (up to 40 MB) or text.

Search finds people and posts (one request after typing stops). Messages work like Primegram X's one-to-one chats,
with photos that load only when tapped; push notifications still come from Primegram X's database. An open chat checks
for new messages every 4 seconds after activity, slowing to every 20 seconds when quiet and stopping in the background.
The unread badge is one count request a minute. Alerts (the bell) show new followers, comments and likes on your posts,
built from Primegram X's own tables, since Primegram X has no notifications table.

## Data saver

On your own profile: **Auto** (default), **On** or **Off**. Auto turns on when the phone's own Data Saver / Lite mode is on
or the connection is 2G/3G. With it on, new photos and avatars wait for a tap; photos seen before show straight away
(they're already on the phone). Videos always wait for a tap. The feed and chats list are saved on the phone, so they
open instantly and offline; signing out removes them. `public/sw.js` keeps the app's own files on the phone. The profile
also shows the data Elite used this month: server answers and uploads exactly, photos when the phone reports their size.

Uploads first try Primegram X's own upload server. That server doesn't accept requests from other sites, so from the
Aurora website they go to the Supabase `media` bucket, the same fallback Primegram X uses.

## Android app

`android/` holds a small app that shows the same web build inside the phone's own browser view (package
`ke.co.primegramx.elite`, Android 7 and newer, internet permission only). The unsigned app is about 69 KB.

```sh
UNSIGNED=1 ./build.sh                                  # check it builds, writes build/unsigned-aligned.apk
KEYSTORE=/path/to/key.jks KEYSTORE_PASS=... ./build.sh  # signed, writes ../../downloads/primegram-elite.apk
```

The build needs the Android SDK (build-tools and platform 34) and a JDK. It prints the size and sha256 to put in the
Prime Store listing. Never commit the signing key. `node android/build-icons.cjs` redraws the icons from `android/icon.svg`.

## Test

```sh
npm run build:app
npx vite preview --outDir build/assets --port 4173
node test/e2e.cjs http://localhost:4173/
node test/e2e-messages.cjs http://localhost:4173/
node test/e2e-saver.cjs http://localhost:4173/
```

`test/mock.cjs` is the pretend backend used by the last two. `node test/perf-scroll.cjs http://localhost:4173/` checks
scrolling on a slowed processor, and `node test/size.cjs` fails if the code grows past its budget (55 KB compressed).

The test needs Playwright and uses a pretend backend, so it never touches real data.
