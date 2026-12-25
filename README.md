# AURORA EMPIRE

Official website of AURORA EMPIRE, the parent company of [Primegram X](https://primegramx.co.ke/). Founded in Kenya.

## Run it

The pages are plain HTML, CSS and JavaScript with no build step. Aurora Motion also needs a server function (Netlify or Vercel).

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Company home page |
| `store.html` | Prime Store: app downloads |
| `get/`, `sitemap.xml` | One search page per app, and the sitemap. Built from `store.html`: after editing a listing run `node scripts/app-pages.mjs` |
| `apps/aurora-ai/` | Aurora AI source: Primegram X's Aurora, copied unchanged, plus its sign-in screen; see its README. `./build.sh` rebuilds `ai/`, `aurora/` and `forge/` |
| `ai/`, `aurora/`, `forge/` | Built Aurora AI, served at `/ai/`, and Aurora's artwork. Rebuild them, don't edit them |
| `motion.html`, `motion.js`, `motion.css` | Aurora Motion, the AI video app |
| `api/motion.js`, `lib/motion.js` | Aurora Motion server (runs as a server function) |
| `api/weather.js`, `lib/weather.js` | Weather for Aurora Launcher: forwards to MET Norway and caches the answers |
| `games/aurora-chase/` | Aurora Chase source; see its README |
| `apps/aurora-dare/` | Aurora Dare source (web and Android); see its DONE.md. `./build.sh` rebuilds `dare/` and `downloads/aurora-dare.apk` |
| `dare/` | Built Aurora Dare website, served at `/dare/`. Rebuild it, don't edit it |
| `apps/vibe-check/` | Vibe Check source (web and Android); see its README |
| `vibe/` | Built Vibe Check website, served at `/vibe/`. Rebuild it, don't edit it |
| `apps/aurora-cinema/` | Aurora Cinema source (web and Android); see its README. `./build.sh` rebuilds `cinema/` and `downloads/aurora-cinema.apk` |
| `cinema/` | Built Aurora Cinema website, served at `/cinema/`. Rebuild it, don't edit it |
| `launcher/` | Aurora Launcher source code (Android Studio project); see its README |
| `apps/auratunes/` | AuraTunes source (Next.js web and Android); see its README. `./build.sh` rebuilds `auratunes/` and `downloads/auratunes.apk` |
| `auratunes/` | Built AuraTunes website, served at `/auratunes/`. Rebuild it, don't edit it |
| `apps/prime-store/` | Prime Store Android app source; see its README |
| `elite/` | PrimeGram Elite, the light version of Primegram X for any phone and slow data, served at `/elite/`. Plain JavaScript, no build step; same accounts and database as Primegram X |
| `test/elite/` | PrimeGram Elite browser tests against a pretend Primegram X database: `node test/elite/run.mjs` (needs Playwright with Chromium) |
| `aurafighters/`, `games/aura-fighters/` | AURA FIGHTERS: the web game (one file, served at `/aurafighters/`) and its Android app; see that folder's README |
| `apps/blocktown-stories/` | BlockTown Stories source: turns an idea into a 9:16 blocky comedy skit with talking characters; see its README. `./build-web.sh` rebuilds `blocktown/` and `lib/blocktown.js` |
| `blocktown/`, `api/blocktown.js` | Built BlockTown Stories website, served at `/blocktown/`, and its server function (set `GROQ_API_KEY`). Rebuild, don't edit the built files |
| `downloads/` | App files served by Prime Store |
| `store.js` | Opens each app from its icon and highlights the visitor's device |
| `store-community.js`, `admin/store.html` | Apps from other developers: their listings in the store, and the admin page that reviews and publishes them |
| `store-real.js` | Prime Store extras: full-screen screenshots, install help, file fingerprints, sorting, categories and recently viewed |
| `backend/store-reviews/` | SQL for the reviews and visit-counter database. Update its app list when you add a listing |
| `compat.js` | Fills in newer browser features for phones with an old Android System WebView (Chrome 80 and up). Load it before a page's other scripts; Aurora Cinema and Aurora Chase bundle it into their APKs |
| `styles.css` | Colours, type and layout |
| `orbit.js` | The orbiting Primegram X badge |
| `assets/` | Images and fonts (font licences are in `assets/fonts/`) |

## Publish it

- **GitHub Pages:** Settings → Pages → Deploy from a branch → `main` → `/ (root)`.
- **Vercel:** import the repository and choose the "Other" framework preset.

Prime Store links to `primegramx.co.ke`, which serves the files from the GitHub releases of `liquid-dream-social`. Those releases must stay publicly accessible, or the downloads stop working.

## Aurora Launcher signing key

Every update must be signed with the same key, or phones will refuse to install it over the old version. Keep the key and its password somewhere private, never in this repository. Raise `versionCode` in `launcher/app/build.gradle.kts` for each release.

## Deploy on Netlify

Import this repository in Netlify. `netlify.toml` holds the build settings. On a credit-based Netlify plan, each production deploy uses credits, and pushes to `main` deploy automatically unless you stop them.

## Set up Aurora Motion on Netlify

1. Buy Vercel AI Gateway credit. Video generation requires a balance of at least $10 (checked November 2026). Create an AI Gateway API key and give it a spending budget.
2. In the Netlify project, add two secret environment variables: `AI_GATEWAY_API_KEY` (that key) and `MOTION_ACCESS_CODE` (a long private code, 12 characters or more). Never commit either one.
3. Redeploy.

Each video is billed to AI Gateway: about $0.03 per second without sound and $0.05 with sound (Veo 3.1 Lite, 720p; prices can change). Anyone who has the code can spend that credit, so change it if it leaks. Test the server logic with `node --test test/*.test.js`.
