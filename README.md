# AURORA EMPIRE

Official website of AURORA EMPIRE, the parent company of [Primegram X](https://primegramx.co.ke/). Founded in Kisii, Kenya.

## Run it

The pages are plain HTML, CSS and JavaScript with no build step. Aurora Motion also needs a Vercel function.

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Company home page |
| `store.html` | Prime Store: app downloads |
| `motion.html`, `motion.js`, `motion.css` | Aurora Motion, the AI video app |
| `api/motion.js`, `lib/motion.js` | Aurora Motion server (runs on Vercel only) |
| `launcher/` | Aurora Launcher source code; run `launcher/build.sh` to build it |
| `downloads/` | App files served by Prime Store |
| `store.js` | Opens each app from its icon and highlights the visitor's device |
| `styles.css` | Colours, type and layout |
| `orbit.js` | The orbiting Primegram X badge |
| `assets/` | Images and fonts (font licences are in `assets/fonts/`) |

## Publish it

- **GitHub Pages:** Settings → Pages → Deploy from a branch → `main` → `/ (root)`.
- **Vercel:** import the repository and choose the "Other" framework preset.

Prime Store links to `primegramx.co.ke`, which serves the files from the GitHub releases of `liquid-dream-social`. Those releases must stay publicly accessible, or the downloads stop working.

## Aurora Launcher signing key

Every update must be signed with the same key, or phones will refuse to install it over the old version. Keep the key and its password somewhere private, never in this repository. Raise `VERSION_CODE` in `launcher/build.sh` for each release.

## Set up Aurora Motion

1. In the Vercel project, add an environment variable `MOTION_ACCESS_CODE` for Production, marked Sensitive, with a long private code (12 characters or more). Never commit it.
2. Buy AI Gateway credit. Vercel requires a balance of at least $10 for video generation (checked November 2026). Set a spending budget too.
3. Redeploy.

Each video is billed to AI Gateway: about $0.03 per second without sound and $0.05 with sound (Veo 3.1 Lite, 720p; prices can change). Anyone who has the code can spend that credit, so change it if it leaks. Test the server logic with `node --test test/`.
